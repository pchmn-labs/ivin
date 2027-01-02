import { HOST_MODULES_GLOBAL } from "@ivin/contracts/plugin"
import type { HostReply } from "@ivin/contracts/plugin"
import * as pluginApiServer from "@ivin/plugin-api/server"
import { AsyncLocalStorage, createHook } from "node:async_hooks"
import { chmodSync, mkdirSync, mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { format } from "node:util"
import { pathToFileURL } from "node:url"
import { parentPort, workerData } from "node:worker_threads"
import { makePluginContext } from "./modules/plugin/adapters/plugin-context.ts"
import { errorOf, failureOf } from "./modules/plugin/rules/method-failure.ts"
import { runningLabel, writeRunning } from "./plugin-running.ts"

if (parentPort === null) throw new Error("The plugin worker runs inside the plugin host.")
const port = parentPort
const runningBuffer = workerData as SharedArrayBuffer

// Which plugin's code is running, through every await, timer and callback it starts.
const running = new AsyncLocalStorage<{ readonly id: string; readonly label: string }>()

// The plugin whose callback runs right now is written where the host's main thread can read it while this thread is stuck.
// By async id, the label of the code that started it.
const owners = new Map<number, string>()
const stack: (string | undefined)[] = []
createHook({
  init: (asyncId) => {
    const label = running.getStore()?.label
    if (label !== undefined) owners.set(asyncId, label)
  },
  before: (asyncId) => {
    stack.push(owners.get(asyncId))
    writeRunning(runningBuffer, stack.at(-1))
  },
  after: () => {
    stack.pop()
    writeRunning(runningBuffer, stack.at(-1))
  },
  destroy: (asyncId) => void owners.delete(asyncId),
}).enable()

// The first synchronous run of a call has no hook yet.
const inPlugin = <A>(id: string, activity: string, run: () => A): A => {
  const label = runningLabel({ id, activity })
  stack.push(label)
  writeRunning(runningBuffer, label)
  try {
    return running.run({ id, label }, run)
  } finally {
    stack.pop()
    writeRunning(runningBuffer, stack.at(-1))
  }
}

const write = (id: string, line: string) => port.postMessage({ type: "log", id, line })

for (const level of ["log", "info", "warn", "error", "debug"] as const) {
  const original = console[level].bind(console)
  console[level] = (...args: unknown[]) => {
    const id = running.getStore()?.id
    if (id === undefined) return original(...args)
    write(id, level === "log" ? format(...args) : `${level}: ${format(...args)}`)
  }
}

// A throw or a rejection after `activate` returned is the plugin's own: logged, the host goes on.
const reportUncaught = (error: unknown) => {
  const id = running.getStore()?.id
  const text = error instanceof Error ? (error.stack ?? error.message) : String(error)
  if (id === undefined) process.stderr.write(`plugin host: uncaught ${text}\n`)
  else write(id, `error: ${text}`)
}
process.on("uncaughtException", reportUncaught)
process.on("unhandledRejection", reportUncaught)

Object.assign(globalThis, {
  [HOST_MODULES_GLOBAL]: { "@ivin/plugin-api/server": pluginApiServer },
})

const active = new Map<string, ReturnType<typeof makePluginContext>>()

const pending = new Map<
  number,
  { readonly resolve: (value: unknown) => void; readonly reject: (error: Error) => void }
>()
let lastCallId = 0

const callServer = (id: string, method: string, args: unknown) =>
  new Promise<unknown>((resolve, reject) => {
    lastCallId += 1
    pending.set(lastCallId, { resolve, reject })
    port.postMessage({ type: "call", callId: lastCallId, id, method, args })
  })

const reply = ({ callId, failure, value }: HostReply) => {
  const waiting = pending.get(callId)
  pending.delete(callId)
  if (failure === null) waiting?.resolve(value)
  else waiting?.reject(errorOf({ ...failure, reason: failure.message }))
}

const activate = (id: string, file: string, dataDir: string | null) =>
  inPlugin(id, "its activate", async () => {
    // The file name holds a hash of its content, so a changed plugin is a new module.
    const module = (await import(pathToFileURL(file).href)) as { activate?: unknown }
    if (typeof module.activate !== "function") {
      throw new Error("The server half exports no activate function.")
    }
    const folder = dataDir ?? mkdtempSync(join(tmpdir(), "ivin-plugin-data-"))
    mkdirSync(folder, { recursive: true, mode: 0o700 })
    // `mode` applies only to a folder just created.
    chmodSync(folder, 0o700)
    const context = makePluginContext(
      (method, args) => callServer(id, method, args) as never,
      folder,
    )
    active.set(id, context)
    await module.activate(context.ctx)
    await context.registered()
  })

const activityOf = (kind: string, payload: unknown) => {
  if (kind === "beforeSpawn") return "its beforeSpawn hook"
  const { name, key } = (payload ?? {}) as { readonly name?: unknown; readonly key?: unknown }
  return `the ${kind} ${String(name ?? key)}`
}

// The agent tool calls still running, by the host's request id.
const dispatches = new Map<number, AbortController>()

const dispatch = (requestId: number, id: string, kind: string, payload: unknown) => {
  const controller = new AbortController()
  // Only an agent tool call, which carries a call token, is aborted when the host stops waiting.
  const call = (payload as { call?: unknown } | null)?.call
  if (kind === "method" && typeof call === "string") dispatches.set(requestId, controller)
  return inPlugin(id, activityOf(kind, payload), async () => {
    const context = active.get(id)
    if (context === undefined) throw new Error("The plugin is not active.")
    return context.dispatch(kind, payload as never, controller.signal)
  }).finally(() => dispatches.delete(requestId))
}

const deactivate = (id: string) =>
  inPlugin(id, "its deactivation", () => {
    const context = active.get(id)
    active.delete(id)
    for (const failure of context?.dispose() ?? []) reportUncaught(failure)
  })

type Request =
  | {
      readonly type: "activate"
      readonly requestId: number
      readonly id: string
      readonly file: string
      readonly dataDir: string | null
    }
  | { readonly type: "deactivate"; readonly requestId: number; readonly id: string }
  | {
      readonly type: "dispatch"
      readonly requestId: number
      readonly id: string
      readonly kind: string
      readonly payload: unknown
    }
  | { readonly type: "ping"; readonly requestId: number }
  | { readonly type: "cancel"; readonly requestId: number }
  | { readonly type: "reply"; readonly reply: HostReply }

const answer = (requestId: number, run: () => unknown) => {
  Promise.resolve()
    .then(run)
    .then(
      (value) => port.postMessage({ type: "result", requestId, ok: true, value }),
      (error: unknown) =>
        port.postMessage({
          type: "result",
          requestId,
          ok: false,
          ...failureOf(error),
        }),
    )
}

port.on("message", (message: Request) => {
  switch (message.type) {
    case "activate":
      return answer(message.requestId, () => activate(message.id, message.file, message.dataDir))
    case "deactivate":
      return answer(message.requestId, () => deactivate(message.id))
    case "dispatch":
      return answer(message.requestId, () =>
        dispatch(message.requestId, message.id, message.kind, message.payload),
      )
    case "cancel":
      return dispatches.get(message.requestId)?.abort()
    case "ping":
      return port.postMessage({ type: "result", requestId: message.requestId, ok: true })
    case "reply":
      return reply(message.reply)
  }
})
port.postMessage({ type: "ready" })
