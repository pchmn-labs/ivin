import { PluginActivateFailed, PluginHandlerFailed, PluginHostRpcs } from "@ivin/contracts/plugin"
import type {
  HostCall,
  HostGroupStopped,
  HostLog,
  HostReply,
  PluginGroup,
} from "@ivin/contracts/plugin"
import { layerProtocolMessagePort } from "@ivin/state/rpc-server-protocol"
import { Effect, Layer, Queue, Stream } from "effect"
import { RpcServer } from "effect/rpc"
import { Worker } from "node:worker_threads"
import { makeRunningBuffer, readRunning } from "./plugin-running.ts"

const send = process.send?.bind(process)
if (send === undefined) throw new Error("The plugin host runs as a child of ivin's server.")

const extension = import.meta.url.endsWith(".ts") ? "ts" : "js"

interface Waiting {
  readonly resolve: (value: unknown) => void
  readonly reject: (error: Error) => void
  // An activation is left unanswered when its worker ends: the server already knows the worker did.
  readonly answeredOnStop: boolean
}

interface GroupWorker {
  readonly worker: Worker
  // Read by this thread, which runs no plugin code, while the worker is stuck.
  readonly running: SharedArrayBuffer
  readonly requests: Map<number, Waiting>
  // False while the worker loads its own modules, before it reads its first message.
  ready: boolean
  stopRequested: boolean
}

const WORKER_STOPPED = "Its plugin worker stopped."

const logs = Effect.runSync(Queue.unbounded<HostLog>())
const calls = Effect.runSync(Queue.unbounded<HostCall>())
const stops = Effect.runSync(Queue.unbounded<HostGroupStopped>())
const workers = new Map<PluginGroup, GroupWorker>()
const groupOf = new Map<string, PluginGroup>()
// Each worker numbers its `ctx` calls from 1: the server sees the host's own numbers.
const callers = new Map<number, { readonly from: GroupWorker; readonly callId: number }>()
let lastCallId = 0
let lastRequestId = 0

const retire = (group: PluginGroup, entry: GroupWorker, reason: string) => {
  if (workers.get(group) !== entry) return
  workers.delete(group)
  for (const [id, held] of groupOf) if (held === group) groupOf.delete(id)
  for (const [callId, { from }] of callers) if (from === entry) callers.delete(callId)
  for (const waiting of entry.requests.values()) {
    if (waiting.answeredOnStop) waiting.reject(new Error(WORKER_STOPPED))
  }
  entry.requests.clear()
  if (!entry.stopRequested) {
    Effect.runSync(Queue.offer(stops, { group, culprit: readRunning(entry.running), reason }))
  }
}

const start = (group: PluginGroup): GroupWorker => {
  const running = makeRunningBuffer()
  const worker = new Worker(new URL(`./plugin-worker.${extension}`, import.meta.url), {
    workerData: running,
  })
  const entry: GroupWorker = {
    worker,
    running,
    requests: new Map(),
    ready: false,
    stopRequested: false,
  }
  workers.set(group, entry)
  worker.on("message", (message: Record<string, unknown>) => {
    switch (message["type"]) {
      case "ready":
        return void (entry.ready = true)
      case "log":
        return void Effect.runSync(
          Queue.offer(logs, { id: message["id"] as string, line: message["line"] as string }),
        )
      case "call": {
        lastCallId += 1
        callers.set(lastCallId, { from: entry, callId: message["callId"] as number })
        return void Effect.runSync(
          Queue.offer(calls, { ...(message as unknown as HostCall), callId: lastCallId }),
        )
      }
      case "result": {
        const waiting = entry.requests.get(message["requestId"] as number)
        entry.requests.delete(message["requestId"] as number)
        if (message["ok"] === true) waiting?.resolve(message["value"])
        else waiting?.reject(new Error(message["reason"] as string))
      }
    }
  })
  // In a worker, `process.exit` ends the worker only.
  worker.on("exit", (code) => retire(group, entry, `exit code ${code}`))
  worker.on("error", (error) => {
    process.stderr.write(`plugin host: the ${group} worker failed: ${error.message}\n`)
    retire(group, entry, error.message)
  })
  return entry
}

const request = (
  entry: GroupWorker | undefined,
  message: Record<string, unknown>,
  answeredOnStop = true,
  signal?: AbortSignal,
) =>
  new Promise<unknown>((resolve, reject) => {
    if (entry === undefined) return reject(new Error("The plugin is not active."))
    lastRequestId += 1
    const requestId = lastRequestId
    entry.requests.set(requestId, { resolve, reject, answeredOnStop })
    entry.worker.postMessage({ ...message, requestId })
    signal?.addEventListener("abort", () => entry.worker.postMessage({ type: "cancel", requestId }))
  })

const workerOf = (id: string) => {
  const group = groupOf.get(id)
  return group === undefined ? undefined : workers.get(group)
}

const reply = (answer: HostReply) => {
  const caller = callers.get(answer.callId)
  callers.delete(answer.callId)
  caller?.from.worker.postMessage({ type: "reply", reply: { ...answer, callId: caller.callId } })
}

const handlers = PluginHostRpcs.toLayer(
  PluginHostRpcs.of({
    "pluginHost.activate": ({ id, file, group, dataDir }) =>
      Effect.tryPromise({
        try: () => {
          groupOf.set(id, group)
          return request(
            workers.get(group) ?? start(group),
            { type: "activate", id, file, dataDir },
            false,
          )
        },
        catch: (error) =>
          new PluginActivateFailed({
            reason: error instanceof Error ? error.message : String(error),
          }),
      }).pipe(Effect.asVoid),
    "pluginHost.deactivate": ({ id }) =>
      Effect.promise(() => {
        const entry = workerOf(id)
        groupOf.delete(id)
        return request(entry, { type: "deactivate", id }).catch(() => undefined)
      }).pipe(Effect.asVoid),
    // No plugin code runs in a group with no worker, or with one that is still starting.
    "pluginHost.ping": ({ group }) =>
      Effect.promise(async () => {
        const entry = workers.get(group)
        if (entry?.ready === true) await request(entry, { type: "ping" }).catch(() => undefined)
      }),
    "pluginHost.culprit": ({ group }) =>
      Effect.sync(() => {
        const entry = workers.get(group)
        return entry === undefined ? null : readRunning(entry.running)
      }),
    "pluginHost.restartGroup": ({ group }) =>
      Effect.promise(async () => {
        const entry = workers.get(group)
        if (entry === undefined) return
        entry.stopRequested = true
        // Settles only once a synchronous native call the worker is in has returned.
        await entry.worker.terminate()
        retire(group, entry, "asked to stop")
      }),
    "pluginHost.stopped": () => Stream.fromQueue(stops),
    "pluginHost.logs": () => Stream.fromQueue(logs),
    "pluginHost.calls": () => Stream.fromQueue(calls),
    "pluginHost.reply": ({ reply: answer }) => Effect.sync(() => reply(answer)),
    "pluginHost.dispatch": ({ id, kind, payload }) =>
      Effect.tryPromise({
        try: (signal) =>
          request(workerOf(id), { type: "dispatch", id, kind, payload }, true, signal),
        catch: (error) =>
          new PluginHandlerFailed({
            reason: error instanceof Error ? error.message : String(error),
          }),
      }) as Effect.Effect<never, PluginHandlerFailed>,
  }),
)

const port = {
  onMessage: (handler: (data: unknown) => void) => process.on("message", handler),
  postMessage: (data: string) => void send(data),
}

// The server's end closing the channel is the signal to stop.
process.on("disconnect", () => process.exit(0))

const serving = RpcServer.layer(PluginHostRpcs, { disableFatalDefects: true }).pipe(
  Layer.provide(handlers),
  Layer.provide(layerProtocolMessagePort(port)),
)

Effect.runFork(
  Layer.launch(
    Layer.effectDiscard(Effect.sync(() => send({ type: "ready" }))).pipe(
      Layer.provideMerge(serving),
    ),
  ),
)
