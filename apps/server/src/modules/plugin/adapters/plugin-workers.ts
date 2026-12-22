import type {
  HostCall,
  HostDispatch,
  HostGroupStopped,
  HostLog,
  HostReply,
  PluginGroup,
} from "@ivin/contracts/plugin"
import { Effect, Queue } from "effect"
import { Worker } from "node:worker_threads"
import { makeRunningBuffer, readRunning } from "../../../plugin-running.ts"
import { errorOf, type Failure } from "../rules/method-failure.ts"

// A worker past it ends with ERR_WORKER_OUT_OF_MEMORY, which reaches the server as a stopped worker.
const HEAP_LIMIT_MB = 512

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
  // The plugins activated, or being activated, in it: the worker ends with the last one.
  readonly active: Set<string>
  // The plugins ever activated in it: a call in the name of any other comes from code posting past `ctx`.
  readonly hosted: Set<string>
  // False while the worker loads its own modules, before it reads its first message.
  ready: boolean
  stopRequested: boolean
}

const WORKER_STOPPED = "Its plugin worker stopped."

export type PluginWorkers = ReturnType<typeof makePluginWorkers>

// Asked to stop and not ended yet: Node's `process.exit` waits for each of them.
const stopping = new Set<Worker>()

export const hasWorkerStillStopping = () => stopping.size > 0

const terminate = (worker: Worker) => {
  stopping.add(worker)
  return worker.terminate().finally(() => stopping.delete(worker))
}

// One worker per group, each running the plugin worker module at `workerFile`.
export const makePluginWorkers = (workerFile: URL | string, heapLimitMb = HEAP_LIMIT_MB) => {
  const logs = Effect.runSync(Queue.unbounded<HostLog>())
  const calls = Effect.runSync(Queue.unbounded<HostCall>())
  const stops = Effect.runSync(Queue.unbounded<HostGroupStopped>())
  const workers = new Map<PluginGroup, GroupWorker>()
  const groupOf = new Map<string, PluginGroup>()
  // Each worker numbers its `ctx` calls from 1: the server sees these numbers instead.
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

  const release = (group: PluginGroup, entry: GroupWorker, id: string) => {
    entry.active.delete(id)
    if (entry.active.size > 0 || workers.get(group) !== entry) return
    entry.stopRequested = true
    // Retired first, so an activation that follows starts a new worker.
    retire(group, entry, "no active plugin")
    void terminate(entry.worker)
  }

  const start = (group: PluginGroup): GroupWorker => {
    const running = makeRunningBuffer()
    const worker = new Worker(workerFile, {
      workerData: running,
      resourceLimits: { maxOldGenerationSizeMb: heapLimitMb },
    })
    const entry: GroupWorker = {
      worker,
      running,
      requests: new Map(),
      active: new Set(),
      hosted: new Set(),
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
          if (!entry.hosted.has(message["id"] as string)) {
            return worker.postMessage({
              type: "reply",
              reply: {
                callId: message["callId"],
                failure: { message: "This worker does not run that plugin." },
                value: null,
              },
            })
          }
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
          else waiting?.reject(errorOf(message as unknown as Failure))
        }
      }
    })
    // In a worker, `process.exit` ends the worker only.
    worker.on("exit", (code) => retire(group, entry, `exit code ${code}`))
    worker.on("error", (error) => {
      process.stderr.write(`plugin workers: the ${group} worker failed: ${error.message}\n`)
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
      signal?.addEventListener("abort", () =>
        entry.worker.postMessage({ type: "cancel", requestId }),
      )
    })

  const workerOf = (id: string) => {
    const group = groupOf.get(id)
    return group === undefined ? undefined : workers.get(group)
  }

  return {
    logs,
    calls,
    stops,
    activate: (plugin: {
      readonly id: string
      readonly file: string
      readonly group: PluginGroup
      readonly dataDir: string | null
    }) => {
      groupOf.set(plugin.id, plugin.group)
      const entry = workers.get(plugin.group) ?? start(plugin.group)
      entry.active.add(plugin.id)
      entry.hosted.add(plugin.id)
      return request(
        entry,
        { type: "activate", id: plugin.id, file: plugin.file, dataDir: plugin.dataDir },
        false,
      ).catch((error: unknown) => {
        release(plugin.group, entry, plugin.id)
        throw error
      })
    },
    deactivate: async (id: string) => {
      const entry = workerOf(id)
      const group = groupOf.get(id)
      groupOf.delete(id)
      await request(entry, { type: "deactivate", id }).catch(() => undefined)
      if (entry !== undefined && group !== undefined) release(group, entry, id)
    },
    // No plugin code runs in a group with no worker, or with one that is still starting.
    ping: async (group: PluginGroup) => {
      const entry = workers.get(group)
      if (entry?.ready === true) await request(entry, { type: "ping" }).catch(() => undefined)
    },
    isRunning: (group: PluginGroup) => workers.has(group),
    culprit: (group: PluginGroup) => {
      const entry = workers.get(group)
      return entry === undefined ? null : readRunning(entry.running)
    },
    restartGroup: async (group: PluginGroup) => {
      const entry = workers.get(group)
      if (entry === undefined) return
      entry.stopRequested = true
      // Settles only once a synchronous native call the worker is in has returned.
      await terminate(entry.worker)
      retire(group, entry, "asked to stop")
    },
    reply: (answer: HostReply) => {
      const caller = callers.get(answer.callId)
      callers.delete(answer.callId)
      caller?.from.worker.postMessage({
        type: "reply",
        reply: { ...answer, callId: caller.callId },
      })
    },
    dispatch: ({ id, kind, payload }: HostDispatch, signal?: AbortSignal) =>
      request(workerOf(id), { type: "dispatch", id, kind, payload }, true, signal),
    // Settles once every worker has ended, which one stuck in a synchronous native call delays.
    stopAll: () => {
      const ending = [...workers].map(([group, entry]) => {
        entry.stopRequested = true
        const ended = terminate(entry.worker)
        retire(group, entry, "asked to stop")
        return ended
      })
      return Promise.allSettled(ending)
    },
  }
}
