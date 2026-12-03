import { PluginActivateFailed, PluginHandlerFailed, PluginHostRpcs } from "@ivin/contracts/plugin"
import type { HostCall, HostLog, HostReply } from "@ivin/contracts/plugin"
import { layerProtocolMessagePort } from "@ivin/state/rpc-server-protocol"
import { Effect, Layer, Queue, Stream } from "effect"
import { RpcServer } from "effect/rpc"
import { Worker } from "node:worker_threads"
import { makeRunningBuffer, readRunning } from "./plugin-running.ts"

const send = process.send?.bind(process)
if (send === undefined) throw new Error("The plugin host runs as a child of ivin's server.")

// This thread runs no plugin code: it relays between the server and the worker that does, so it can always say who holds the worker.
const running = makeRunningBuffer()
const extension = import.meta.url.endsWith(".ts") ? "ts" : "js"
const worker = new Worker(new URL(`./plugin-worker.${extension}`, import.meta.url), {
  workerData: running,
})

const logs = Effect.runSync(Queue.unbounded<HostLog>())
const calls = Effect.runSync(Queue.unbounded<HostCall>())
const requests = new Map<
  number,
  { readonly resolve: (value: unknown) => void; readonly reject: (error: Error) => void }
>()
let lastRequestId = 0

const request = (message: Record<string, unknown>) =>
  new Promise<unknown>((resolve, reject) => {
    lastRequestId += 1
    requests.set(lastRequestId, { resolve, reject })
    worker.postMessage({ ...message, requestId: lastRequestId })
  })

worker.on("message", (message: Record<string, unknown>) => {
  switch (message["type"]) {
    case "ready":
      return send({ type: "ready" })
    case "log":
      return void Effect.runSync(
        Queue.offer(logs, { id: message["id"] as string, line: message["line"] as string }),
      )
    case "call":
      return void Effect.runSync(Queue.offer(calls, message as unknown as HostCall))
    case "result": {
      const waiting = requests.get(message["requestId"] as number)
      requests.delete(message["requestId"] as number)
      if (message["ok"] === true) waiting?.resolve(message["value"])
      else waiting?.reject(new Error(message["reason"] as string))
    }
  }
})

// The worker ending by itself (a plugin called `process.exit`, or a crash): the server learns who held it, then the host goes.
worker.on("exit", (code) => {
  send({ type: "stopped", id: readRunning(running), reason: `exit code ${code}` })
  process.exit(code === 0 ? 1 : code)
})
worker.on("error", (error) => {
  send({ type: "stopped", id: readRunning(running), reason: error.message })
  process.exit(1)
})

const reply = (answer: HostReply) => worker.postMessage({ type: "reply", reply: answer })

const handlers = PluginHostRpcs.toLayer(
  PluginHostRpcs.of({
    "pluginHost.activate": ({ id, file }) =>
      Effect.tryPromise({
        try: () => request({ type: "activate", id, file }),
        catch: (error) =>
          new PluginActivateFailed({
            reason: error instanceof Error ? error.message : String(error),
          }),
      }).pipe(Effect.asVoid),
    "pluginHost.deactivate": ({ id }) =>
      Effect.promise(() => request({ type: "deactivate", id }).catch(() => undefined)).pipe(
        Effect.asVoid,
      ),
    "pluginHost.ping": () => Effect.promise(() => request({ type: "ping" })).pipe(Effect.asVoid),
    "pluginHost.culprit": () => Effect.sync(() => readRunning(running)),
    "pluginHost.logs": () => Stream.fromQueue(logs),
    "pluginHost.calls": () => Stream.fromQueue(calls),
    "pluginHost.reply": ({ reply: answer }) => Effect.sync(() => reply(answer)),
    "pluginHost.dispatch": ({ id, kind, payload }) =>
      Effect.tryPromise({
        try: () => request({ type: "dispatch", id, kind, payload }),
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

Effect.runFork(
  Layer.launch(
    RpcServer.layer(PluginHostRpcs, { disableFatalDefects: true }).pipe(
      Layer.provide(handlers),
      Layer.provide(layerProtocolMessagePort(port)),
    ),
  ),
)
