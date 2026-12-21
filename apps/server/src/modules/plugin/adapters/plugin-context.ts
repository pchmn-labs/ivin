import type { Harness } from "@ivin/contracts/harness"
import type {
  ExecResult,
  Json,
  ServerContext,
  Session,
  SpawnPatch,
  Tab,
  TranscriptEvent,
} from "@ivin/plugin-api/server"
import type { PluginFetchResponse } from "@ivin/contracts/plugin-fetch"
import { decodeFetchResponse, encodeFetchRequest } from "@ivin/state/plugin-fetch-wire"
import { AsyncLocalStorage } from "node:async_hooks"
import { execFile, type ChildProcess } from "node:child_process"
import { existsSync } from "node:fs"

const EXEC_TIMEOUT = 30_000

export type CallServer = (method: string, args: Json) => Promise<Json>

type CommandHandler = Parameters<ServerContext["commands"]["register"]>[1]
type PollFunction = () =>
  | void
  | { readonly every: number }
  | Promise<void | { readonly every: number }>

// The agent tool call a command handler runs in, through every await it starts: its approvals belong to it.
const runningCall = new AsyncLocalStorage<{
  readonly call: string | null
  readonly signal: AbortSignal
}>()

const orNull = (value: Json | void | undefined): Json => (value === undefined ? null : value)

const commandId = (pluginId: string, id: string) =>
  pluginId === "" || id.includes(".") ? id : `${pluginId}.${id}`

// `callServer` carries the plugin's calls to the server, which answers them.
export const makePluginContext = (
  callServer: CallServer = () => Promise.resolve(null),
  dataDir = "",
  pluginId = "",
) => {
  const controller = new AbortController()
  const disposers: Array<() => void> = []
  // Registrations the server must know before `activate` is done: `ivin run` may come right after.
  const registering: Promise<unknown>[] = []
  const transcriptHandlers: Array<(session: Session, event: TranscriptEvent) => void> = []
  const sessionHandlers: Array<(session: Session) => void> = []
  const sessionChangedHandlers: Array<(session: Session, previous: Session) => void> = []
  const eventHandlers = new Map<string, Array<(payload: { [key: string]: Json }) => void>>()
  const settingHandlers: Array<(key: string, value: Json) => void> = []
  const commands = new Map<string, CommandHandler>()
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
  const subscribeOnce = (handlers: unknown[], method: string) => {
    if (handlers.length === 0) void announce(method)
  }
  const on =
    <A>(kind: string, read: (payload: { [key: string]: Json }) => A) =>
    (handler: (value: A) => void) => {
      const handlers = eventHandlers.get(kind) ?? []
      if (handlers.length === 0) void announce("events.subscribe", { kind })
      eventHandlers.set(kind, [...handlers, (payload) => handler(read(payload))])
    }
  const sessionOf = (payload: { [key: string]: Json }) => payload["session"] as unknown as Session
  const tabOf = (payload: { [key: string]: Json }) => payload["tab"] as unknown as Tab
  const permit = async (call: Json) => void (await callServer("permission.check", { call }))

  const ctx: ServerContext = {
    signal: controller.signal,
    dataDir,
    transcript: {
      onEvent: (handler) => {
        subscribeOnce(transcriptHandlers, "transcript.subscribe")
        transcriptHandlers.push(handler)
      },
      getEvent: (eventId) =>
        optional("transcript.getEvent", { eventId }) as Promise<TranscriptEvent | undefined>,
    },
    sessions: {
      onCreated: (handler) => {
        subscribeOnce(sessionHandlers, "sessions.subscribe")
        sessionHandlers.push(handler)
      },
      onStarted: on("sessionStarted", sessionOf),
      onArchived: on("sessionArchived", sessionOf),
      onRestored: on("sessionRestored", sessionOf),
      onDeleted: on("sessionDeleted", (payload) => payload["sessionId"] as string),
      onChanged: (handler) => {
        subscribeOnce(sessionChangedHandlers, "sessions.subscribeChanged")
        sessionChangedHandlers.push(handler)
      },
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
    tabs: {
      onOpened: on("tabOpened", tabOf),
      onClosed: on("tabClosed", tabOf),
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
    commands: {
      register: (id, handler, options = {}) => {
        const command = commandId(pluginId, id)
        commands.set(command, handler)
        void announce("commands.register", {
          command,
          description: options.description ?? null,
          ...(options.input === undefined ? {} : { input: options.input }),
        })
        return () => {
          if (commands.get(command) !== handler) return
          commands.delete(command)
          void callServer("commands.unregister", { command }).catch(() => undefined)
        }
      },
      run: (id, args = null) =>
        callServer("commands.run", { command: commandId(pluginId, id), args }) as Promise<never>,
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
      onChange: (handler) => {
        subscribeOnce(settingHandlers, "settings.subscribe")
        settingHandlers.push(handler)
      },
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
          allowedHosts: [...(options?.allowedHosts ?? [])],
        }) as Promise<never>,
      navigate: (key, url, options) =>
        callServer("webPages.drive", {
          kind: "navigate",
          key,
          url,
          allowedHosts: [...options.allowedHosts],
        }) as Promise<never>,
      close: async (key) => void (await callServer("webPages.drive", { kind: "close", key })),
      snapshot: (key, options) =>
        callServer("webPages.drive", {
          kind: "snapshot",
          key,
          allowedHosts: [...options.allowedHosts],
        }) as Promise<never>,
      readText: (key, options) =>
        callServer("webPages.drive", {
          kind: "read_text",
          key,
          allowedHosts: [...options.allowedHosts],
        }) as Promise<never>,
      screenshot: (key, options) =>
        callServer("webPages.drive", {
          kind: "screenshot",
          key,
          allowedHosts: [...options.allowedHosts],
        }) as Promise<never>,
      console: (key, options) =>
        callServer("webPages.drive", {
          kind: "console",
          key,
          allowedHosts: [...options.allowedHosts],
        }) as Promise<never>,
      click: (key, ref, options) =>
        callServer("webPages.drive", {
          kind: "click",
          key,
          ref,
          allowedHosts: [...options.allowedHosts],
        }) as Promise<never>,
      type: (key, ref, text, options) =>
        callServer("webPages.drive", {
          kind: "type",
          key,
          ref,
          text,
          ...(options.clear === undefined ? {} : { clear: options.clear }),
          ...(options.submit === undefined ? {} : { submit: options.submit }),
          allowedHosts: [...options.allowedHosts],
        }) as Promise<never>,
      press: (key, keyName, options) =>
        callServer("webPages.drive", {
          kind: "press",
          key,
          keyName,
          ...(options.ref === undefined ? {} : { ref: options.ref }),
          allowedHosts: [...options.allowedHosts],
        }) as Promise<never>,
      evaluate: (key, expression, options) =>
        callServer("webPages.drive", {
          kind: "evaluate",
          key,
          expression,
          allowedHosts: [...options.allowedHosts],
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
        case "transcript":
          for (const handler of transcriptHandlers) {
            handler(
              data["session"] as unknown as Session,
              data["event"] as unknown as TranscriptEvent,
            )
          }
          return null
        case "sessionCreated":
          for (const handler of sessionHandlers) handler(data["session"] as unknown as Session)
          return null
        case "sessionChanged":
          for (const handler of sessionChangedHandlers)
            handler(sessionOf(data), data["previous"] as unknown as Session)
          return null
        case "sessionStarted":
        case "sessionArchived":
        case "sessionRestored":
        case "sessionDeleted":
        case "tabOpened":
        case "tabClosed":
          for (const handler of eventHandlers.get(kind) ?? []) handler(data)
          return null
        case "settingChanged":
          for (const handler of settingHandlers)
            handler(data["key"] as string, data["value"] as Json)
          return null
        case "command": {
          const handler = commands.get(data["command"] as string)
          if (handler === undefined)
            throw new Error(`No command named ${data["command"] as string}.`)
          const sessionId = data["sessionId"]
          const call = data["call"]
          return orNull(
            await runningCall.run({ call: typeof call === "string" ? call : null, signal }, () =>
              handler(data["args"] ?? null, {
                sessionId: typeof sessionId === "string" ? sessionId : null,
                signal,
              }),
            ),
          )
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
