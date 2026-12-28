import type { Harness } from "@ivin/contracts/harness"
import {
  MethodError,
  type ExecResult,
  type Json,
  type MethodCall,
  type MethodCaller,
  type ServerContext,
  type SpawnPatch,
  type TranscriptEvent,
  type WebPageDriveOptions,
} from "@ivin/plugin-api/server"
import type { PluginFetchResponse } from "@ivin/contracts/plugin-fetch"
import { decodeFetchResponse, encodeFetchRequest } from "@ivin/state/plugin-fetch-wire"
import { AsyncLocalStorage } from "node:async_hooks"
import { execFile, type ChildProcess } from "node:child_process"
import { existsSync } from "node:fs"
import { argsCheck, wrongFieldsText } from "../rules/check-args.ts"
import { handlerError } from "../rules/method-failure.ts"

const EXEC_TIMEOUT = 30_000

export type CallServer = (method: string, args: Json) => Promise<Json>

const driveOptions = (options: WebPageDriveOptions | undefined) => ({
  allowedHosts: [...(options?.allowedHosts ?? [])],
  ...(options?.agentTurn === undefined ? {} : { agentTurn: { ...options.agentTurn } }),
})

interface Method {
  // What the handler gets when the caller gave no arguments.
  readonly noArgs: Json
  readonly check: ReturnType<typeof argsCheck> | null
  readonly handler: (args: Json, call: MethodCall) => Json | Promise<Json | void> | void
}
interface EventListener {
  // The transcript event type and the annotation kind it wants, null for every one.
  readonly type: string | null
  readonly kind: string | null
  readonly handler: (event: { readonly [key: string]: Json }) => void
}
type PollFunction = () =>
  | void
  | { readonly every: number }
  | Promise<void | { readonly every: number }>

// The agent tool call a method's handler runs in, through every await it starts: its approvals belong to it.
const runningCall = new AsyncLocalStorage<{
  readonly call: string | null
  readonly signal: AbortSignal
}>()

const checkOf = (name: string, args: { readonly [key: string]: Json }) => {
  try {
    return argsCheck(args)
  } catch (error) {
    throw new Error(
      `The args of the method ${name} are not a JSON Schema (draft 2020-12): ${error instanceof Error ? error.message : String(error)}`,
      { cause: error },
    )
  }
}

const orNull = (value: Json | void | undefined): Json => (value === undefined ? null : value)

// `callServer` carries the plugin's calls to the server, which answers them.
export const makePluginContext = (
  callServer: CallServer = () => Promise.resolve(null),
  dataDir = "",
) => {
  const controller = new AbortController()
  const disposers: Array<() => void> = []
  // Registrations the server must know before `activate` is done: `ivin run` may come right after.
  const registering: Promise<unknown>[] = []
  const eventListeners = new Map<string, Set<EventListener>>()
  // By name, without the plugin's id.
  const methods = new Map<string, Method>()
  const polls = new Map<string, PollFunction>()
  const spawnHandlers: Array<
    (spawn: {
      readonly sessionId: string
      readonly harness: Harness
    }) => SpawnPatch | Promise<SpawnPatch | void> | void
  > = []
  const children = new Set<ChildProcess>()
  const stoppedWithPlugin = new WeakSet<ChildProcess>()

  const register = (disposer: () => void) => {
    disposers.push(disposer)
  }
  const announce = (method: string, args: Json = null) => {
    const call = callServer(method, args)
    registering.push(call.catch(() => undefined))
    return call
  }
  const optional = async (method: string, args: Json) => {
    const answer = (await callServer(method, args)) as { value?: Json } | null
    return answer !== null && "value" in answer ? answer.value : undefined
  }
  const listen = (name: string, { type, kind, handler }: EventListener) => {
    const listeners = eventListeners.get(name) ?? new Set()
    eventListeners.set(name, listeners)
    const subscribed = () =>
      [...listeners].some((other) => other.type === type && other.kind === kind)
    if (!subscribed()) void announce("events.subscribe", { name, type, kind })
    const listener = { type, kind, handler }
    listeners.add(listener)
    return () => {
      if (!listeners.delete(listener) || subscribed()) return
      // After a reload, the subscription under this id is the new version's.
      if (controller.signal.aborted) return
      void callServer("events.unsubscribe", { name, type, kind }).catch(() => undefined)
    }
  }
  const permit = async (call: Json) => void (await callServer("permission.check", { call }))

  const ctx: ServerContext = {
    signal: controller.signal,
    dataDir,
    events: {
      on: ((
        name: string,
        filter: { readonly type?: string; readonly kind?: string } | EventListener["handler"],
        handler?: EventListener["handler"],
      ) =>
        typeof filter === "function"
          ? listen(name, { type: null, kind: null, handler: filter })
          : listen(name, {
              type: filter.type ?? null,
              kind: filter.kind ?? null,
              handler: handler!,
            })) as ServerContext["events"]["on"],
    },
    transcript: {
      getEvent: (eventId) =>
        optional("transcript.getEvent", { eventId }) as Promise<TranscriptEvent | undefined>,
      listEvents: (sessionId, { type, after, limit } = {}) =>
        callServer("transcript.listEvents", {
          sessionId,
          type: type ?? null,
          after: after ?? null,
          limit: limit ?? null,
        }) as Promise<never>,
    },
    sessions: {
      list: () => callServer("sessions.list", null) as Promise<never>,
      get: (sessionId) => optional("sessions.get", { sessionId }) as Promise<never>,
      send: async (sessionId, text) => {
        await permit({ member: "sessions.send" })
        return (await callServer("sessions.send", { sessionId, text })) as never
      },
      create: async ({ projectPath, text, workingFolder }) => {
        await permit({ member: "sessions.create" })
        return (await callServer("sessions.create", {
          projectPath,
          text: text ?? null,
          ...(workingFolder === undefined ? {} : { workingFolder }),
        })) as never
      },
    },
    annotations: {
      add: (target, { kind, data }) =>
        callServer("annotations.add", { target, kind, data: data as Json }) as Promise<never>,
      remove: async (id) => void (await callServer("annotations.remove", { id })),
      list: (target, kind) =>
        callServer(
          "annotations.list",
          kind === undefined ? { target } : { target, kind },
        ) as Promise<never>,
      listAll: (target, kind) =>
        callServer(
          "annotations.listAll",
          kind === undefined ? { target } : { target, kind },
        ) as Promise<never>,
    },
    storage: {
      get: (key) => optional("storage.get", { key }),
      set: async (key, value) => void (await callServer("storage.set", { key, value })),
    },
    methods: {
      register: (name, options, handler) => {
        const { description, args, agentTool } = options
        // The server refuses both too; thrown here, the plugin's author sees which call it was.
        if (name === "" || name.includes("."))
          throw new Error(
            `"${name}" is not a method's name: ivin adds the plugin's id and the dot.`,
          )
        if (agentTool === true && args === undefined)
          throw new Error(`The method ${name} is an agent tool, which needs args.`)
        const method: Method = {
          check: args === undefined ? null : checkOf(name, args),
          noArgs: args?.["type"] === "object" ? {} : null,
          handler: handler as unknown as Method["handler"],
        }
        methods.set(name, method)
        void announce("methods.register", {
          name,
          description: description ?? null,
          ...(args === undefined ? {} : { args }),
          agentTool: agentTool === true,
        })
        return () => {
          if (methods.get(name) !== method) return
          methods.delete(name)
          void callServer("methods.unregister", { name }).catch(() => undefined)
        }
      },
      call: (id, ...[args]) =>
        callServer("methods.call", {
          method: id,
          args: args ?? null,
        }) as Promise<never>,
    },
    approvals: {
      request: async (sessionId, { title, detail, choices }) => {
        const running = runningCall.getStore()
        if (running?.signal.aborted === true) return null
        const answer = (await callServer("approvals.request", {
          ...(running?.call == null ? {} : { call: running.call }),
          sessionId,
          title,
          detail: detail ?? null,
          choices: choices.map(({ id, label, deny }) =>
            deny === undefined ? { id, label } : { id, label, deny },
          ),
        })) as { choice?: string | null } | null
        return answer?.choice ?? null
      },
    },
    settings: {
      get: (key) => optional("settings.get", { key }) as Promise<never>,
      set: async (key, value) => void (await callServer("settings.set", { key, value })),
    },
    views: {
      open: async (sessionId, view, params = {}) =>
        void (await callServer("views.open", { sessionId, view, params })),
    },
    webPages: {
      list: (prefix) => callServer("webPages.drive", { kind: "list", prefix }) as Promise<never>,
      open: (key, url, options) =>
        callServer("webPages.drive", {
          kind: "open",
          key,
          url,
          ...(options?.project === undefined ? {} : { project: options.project }),
          ...driveOptions(options),
        }) as Promise<never>,
      navigate: (key, url, options) =>
        callServer("webPages.drive", {
          kind: "navigate",
          key,
          url,
          ...driveOptions(options),
        }) as Promise<never>,
      close: async (key) => void (await callServer("webPages.drive", { kind: "close", key })),
      snapshot: (key, options) =>
        callServer("webPages.drive", {
          kind: "snapshot",
          key,
          ...driveOptions(options),
        }) as Promise<never>,
      readText: (key, options) =>
        callServer("webPages.drive", {
          kind: "read_text",
          key,
          ...driveOptions(options),
        }) as Promise<never>,
      screenshot: (key, options) =>
        callServer("webPages.drive", {
          kind: "screenshot",
          key,
          ...driveOptions(options),
        }) as Promise<never>,
      console: (key, options) =>
        callServer("webPages.drive", {
          kind: "console",
          key,
          ...driveOptions(options),
        }) as Promise<never>,
      click: (key, ref, options) =>
        callServer("webPages.drive", {
          kind: "click",
          key,
          ref,
          ...driveOptions(options),
        }) as Promise<never>,
      type: (key, ref, text, options) =>
        callServer("webPages.drive", {
          kind: "type",
          key,
          ref,
          text,
          ...(options.clear === undefined ? {} : { clear: options.clear }),
          ...(options.submit === undefined ? {} : { submit: options.submit }),
          ...driveOptions(options),
        }) as Promise<never>,
      press: (key, keyName, options) =>
        callServer("webPages.drive", {
          kind: "press",
          key,
          keyName,
          ...(options.ref === undefined ? {} : { ref: options.ref }),
          ...driveOptions(options),
        }) as Promise<never>,
      evaluate: (key, expression, options) =>
        callServer("webPages.drive", {
          kind: "evaluate",
          key,
          expression,
          ...driveOptions(options),
        }) as Promise<never>,
    },
    exec: async (program, args, options = {}) => {
      const answer = (await callServer("permission.check", {
        call: { member: "exec", binary: program },
      })) as { path?: unknown } | null
      if (typeof answer?.path === "string") process.env["PATH"] = answer.path
      const timeout = options.timeout ?? EXEC_TIMEOUT
      return new Promise<ExecResult>((resolve, reject) => {
        const child = execFile(
          program,
          [...args],
          {
            ...(options.cwd === undefined ? {} : { cwd: options.cwd }),
            ...(options.env === undefined ? {} : { env: { ...process.env, ...options.env } }),
            timeout,
            killSignal: "SIGKILL",
            maxBuffer: 64 * 1024 * 1024,
          },
          (error, stdout, stderr) => {
            children.delete(child)
            if (error?.killed === true && !stoppedWithPlugin.has(child)) {
              reject(new Error(`${program} ran over its ${timeout} ms limit and was killed.`))
              return
            }
            // A string code is the system refusing to start it; a signal or an exit code is its result.
            if (error !== null && typeof error.code === "string") {
              // Node reports a missing cwd as the program missing: `spawn <program> ENOENT`.
              const folderGone =
                error.code === "ENOENT" && options.cwd !== undefined && !existsSync(options.cwd)
              reject(
                new Error(folderGone ? `Working folder not found: ${options.cwd}` : error.message),
              )
              return
            }
            resolve({ stdout, stderr, exitCode: child.exitCode })
          },
        )
        children.add(child)
        if (options.input !== undefined) {
          // A program that ends without reading its input breaks the pipe: its exit code is what counts.
          child.stdin?.on("error", () => undefined)
          child.stdin?.end(options.input)
        }
      })
    },
    fetch: async (input, init) => {
      const request = (await encodeFetchRequest(input, init)) as unknown as Json
      const answer = await callServer("fetch", { request })
      return decodeFetchResponse(answer as unknown as PluginFetchResponse)
    },
    poll: (key, fn, { every }) => {
      polls.set(key, fn)
      void announce("poll.register", { key, every })
      return () => {
        if (polls.get(key) !== fn) return
        polls.delete(key)
        void callServer("poll.unregister", { key }).catch(() => undefined)
      }
    },
    setInterval: (fn, ms) => {
      const timer = setInterval(fn, ms)
      register(() => clearInterval(timer))
    },
    harness: {
      beforeSpawn: (handler) => {
        if (spawnHandlers.length === 0) {
          const subscribing = permit({ member: "harness.beforeSpawn" }).then(() =>
            callServer("beforeSpawn.subscribe", null),
          )
          // A refusal is in the plugin's log; the rest of `activate` still counts.
          registering.push(subscribing.catch(() => undefined))
        }
        spawnHandlers.push(handler)
      },
    },
  }

  register(() => {
    for (const child of children) {
      stoppedWithPlugin.add(child)
      child.kill("SIGKILL")
    }
    children.clear()
  })

  return {
    ctx,
    register,
    // Done when the server knows everything `activate` registered.
    registered: async () => void (await Promise.all(registering.splice(0))),
    // What the server tells the plugin: the handlers' results, or what a handler threw.
    dispatch: async (
      kind: string,
      payload: Json,
      signal: AbortSignal = new AbortController().signal,
    ): Promise<Json> => {
      const data = (payload ?? {}) as { [key: string]: Json }
      switch (kind) {
        case "event": {
          const event = data["event"] as { readonly [key: string]: Json }
          const transcriptType = (event["event"] as { readonly type?: Json } | undefined)?.type
          const annotationKind = (event["annotation"] as { readonly kind?: Json } | undefined)?.kind
          const listeners = eventListeners.get(data["name"] as string) ?? new Set()
          const matching = [...listeners].filter(
            ({ type, kind }) =>
              (type === null || type === transcriptType) &&
              (kind === null || kind === annotationKind),
          )
          for (const listener of matching) {
            // An earlier handler of this event may have stopped this one.
            if (listeners.has(listener)) listener.handler(event)
          }
          return null
        }
        case "method": {
          const name = data["name"] as string
          const method = methods.get(name)
          if (method === undefined) throw new Error(`No method named ${name}.`)
          const args = data["args"] ?? method.noArgs
          const wrong = method.check?.(args) ?? []
          if (wrong.length > 0)
            throw new MethodError("invalid_args", `Wrong arguments: ${wrongFieldsText(wrong)}.`, {
              fields: wrong.map((field) => ({ ...field })),
            })
          const call = data["call"]
          try {
            return orNull(
              await runningCall.run({ call: typeof call === "string" ? call : null, signal }, () =>
                method.handler(args, { caller: data["caller"] as MethodCaller, signal }),
              ),
            )
          } catch (error) {
            throw handlerError(error)
          }
        }
        case "beforeSpawn": {
          let env: Record<string, string> = {}
          for (const handler of spawnHandlers) {
            const patch = await handler({
              sessionId: data["sessionId"] as string,
              harness: data["harness"] as Harness,
            })
            env = { ...env, ...patch?.env }
          }
          return { env }
        }
        case "poll": {
          const result = await polls.get(data["key"] as string)?.()
          return result === undefined ? null : { every: result.every }
        }
        default:
          throw new Error(`Unknown dispatch ${kind}`)
      }
    },
    // The caller logs what the disposers threw against the plugin.
    dispose: (): unknown[] => {
      controller.abort()
      const failures: unknown[] = []
      for (const disposer of disposers.splice(0).reverse()) {
        try {
          disposer()
        } catch (error) {
          failures.push(error)
        }
      }
      return failures
    },
  }
}
