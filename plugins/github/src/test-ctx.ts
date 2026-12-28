import type {
  Annotation,
  AnnotationTarget,
  ExecOptions,
  ExecResult,
  Json,
  MethodCaller,
  MethodParameters,
  MethodResult,
  PluginEvents,
  PluginMethods,
  ServerContext,
  Session,
  SpawnPatch,
  TranscriptEvent,
} from "@ivin/plugin-api/server"
import { activate } from "./server.ts"

export interface ExecCall {
  readonly program: string
  readonly args: ReadonlyArray<string>
  readonly options: ExecOptions | undefined
}

type Reply = Partial<ExecResult> | Error

interface Poll {
  readonly fn: () => void | { readonly every: number } | Promise<void | { readonly every: number }>
  every: number
  stopped: boolean
}

const ok = (stdout: string): ExecResult => ({ stdout, stderr: "", exitCode: 0 })

export const makeSession = (id: string, fields: Partial<Session> = {}): Session =>
  ({
    id,
    projectPath: "/shop",
    workingFolder: "/shop",
    inWorktree: false,
    branch: null,
    title: id,
    ...fields,
  }) as Session

const sessionIdOf = (target: AnnotationTarget) =>
  target._tag === "session" ? target.sessionId : ""

export interface Start {
  readonly sessions?: ReadonlyArray<Session>
  readonly storage?: Readonly<Record<string, Json>>
  readonly annotations?: ReadonlyArray<{ ns: string; sessionId: string; kind: string; data: Json }>
  // A prefix may start with `[<cwd>] ` to answer only in that folder.
  readonly replies?: ReadonlyArray<[string, Reply | string]>
}

export const fakeCtx = (start: Start = {}) => {
  const sessions = new Map<string, Session>(start.sessions?.map((s) => [s.id, s]))
  const listeners: Array<{ name: string; type: string | null; handler: (event: never) => void }> =
    []
  const send = <E extends keyof PluginEvents>(name: E, event: PluginEvents[E]) => {
    const type = "event" in event ? event.event.type : null
    for (const listener of listeners) {
      if (listener.name === name && (listener.type === null || listener.type === type))
        listener.handler(event as never)
    }
  }
  const fullEvents = new Map<string, TranscriptEvent>()
  let nextEvent = 1
  const spawns: Array<
    (spawn: {
      sessionId: string
      harness: "claude"
    }) => SpawnPatch | Promise<SpawnPatch | void> | void
  > = []
  const methods = new Map<string, Parameters<ServerContext["methods"]["register"]>[2]>()
  const schemas = new Map<string, { readonly [key: string]: Json }>()
  const polls = new Map<string, Poll>()
  const storage = new Map<string, Json>(Object.entries(start.storage ?? {}))
  const annotations: Annotation[] = []
  const calls: ExecCall[] = []
  const replies: Array<{ prefix: string; reply: Reply }> = []
  let nextId = 1

  const ctx: ServerContext = {
    signal: new AbortController().signal,
    dataDir: "/tmp/ivin-test-plugin-data",
    fetch: () => Promise.reject(new Error("The github plugin reads GitHub through gh, not fetch.")),
    events: {
      on: (
        name: string,
        filter: { readonly type?: string; readonly kind?: string } | ((event: never) => void),
        handler?: (event: never) => void,
      ) => {
        listeners.push(
          typeof filter === "function"
            ? { name, type: null, handler: filter }
            : { name, type: filter.type ?? null, handler: handler! },
        )
        return () => {}
      },
    },
    transcript: {
      getEvent: async (eventId) => fullEvents.get(eventId),
      listEvents: async () => ({ events: [], next: null }),
    },
    sessions: {
      list: async () => [...sessions.values()],
      get: async (id) => sessions.get(id),
      send: () => Promise.reject(new Error("not in these tests")),
      create: () => Promise.reject(new Error("not in these tests")),
    },
    annotations: {
      add: async (target, annotation) => {
        const data = JSON.parse(JSON.stringify(annotation.data)) as Json
        const url = (data as { url?: unknown }).url
        const same = annotations.findIndex(
          (a) =>
            a.ns === "github" &&
            a.kind === annotation.kind &&
            sessionIdOf(a.target) === sessionIdOf(target) &&
            (a.data as { url?: unknown }).url === url,
        )
        if (same >= 0) {
          const updated = { ...annotations[same]!, data }
          annotations[same] = updated
          return updated
        }
        const added = {
          id: `a${nextId++}`,
          target,
          ns: "github",
          kind: annotation.kind,
          data,
        } as unknown as Annotation
        annotations.push(added)
        return added
      },
      remove: async (id) => {
        const index = annotations.findIndex((a) => a.id === id)
        if (index >= 0) annotations.splice(index, 1)
      },
      list: async (target, kind) =>
        annotations.filter(
          (a) =>
            a.ns === "github" &&
            sessionIdOf(a.target) === sessionIdOf(target) &&
            (kind === undefined || a.kind === kind),
        ),
      listAll: async (target, kind) =>
        annotations.filter(
          (a) =>
            sessionIdOf(a.target) === sessionIdOf(target) &&
            (kind === undefined || a.kind === kind),
        ),
    },
    storage: {
      get: async (key) => storage.get(key),
      set: async (key, value) => void storage.set(key, JSON.parse(JSON.stringify(value)) as Json),
    },
    methods: {
      register: (name, { args }, handler) => {
        if (args !== undefined) schemas.set(`github.${name}`, args)
        methods.set(`github.${name}`, handler as never)
        return () => void methods.delete(`github.${name}`)
      },
      call: async () => null as never,
    },
    approvals: { request: async () => null },
    settings: { get: async () => undefined, set: async () => {} },
    views: { open: async () => {} },
    webPages: {
      list: async () => [],
      open: async () => ({ url: "", title: "" }),
      navigate: async () => ({ url: "", title: "" }),
      close: async () => {},
      snapshot: async () => ({ url: "", title: "", snapshot: "" }),
      readText: async () => ({ url: "", title: "", text: "" }),
      screenshot: async () => ({ data: "", mimeType: "image/png" }),
      console: async () => ({ url: "", messages: [] }),
      click: async () => ({ url: "", title: "" }),
      type: async () => ({ url: "", title: "" }),
      press: async () => ({ url: "", title: "" }),
      evaluate: async () => ({ url: "", result: null }),
    },
    exec: async (program, args, options) => {
      calls.push({ program, args, options })
      const line = [program, ...args].join(" ")
      const inFolder = `[${options?.cwd ?? ""}] ${line}`
      const hit = [...replies]
        .reverse()
        .find((r) => line.startsWith(r.prefix) || inFolder.startsWith(r.prefix))
      if (hit === undefined) return { stdout: "", stderr: `unscripted: ${line}`, exitCode: 1 }
      if (hit.reply instanceof Error) throw hit.reply
      return { stdout: "", stderr: "", exitCode: 0, ...hit.reply }
    },
    poll: (key, fn, options) => {
      const poll: Poll = { fn, every: options.every, stopped: false }
      polls.set(key, poll)
      return () => {
        poll.stopped = true
      }
    },
    setInterval: () => {},
    harness: { beforeSpawn: (handler) => void spawns.push(handler) },
  }

  for (const [prefix, reply] of start.replies ?? []) {
    replies.push({ prefix, reply: typeof reply === "string" ? ok(reply) : reply })
  }
  for (const seeded of start.annotations ?? []) {
    annotations.push({
      id: `a${nextId++}`,
      target: { _tag: "session", sessionId: seeded.sessionId },
      ns: seeded.ns,
      kind: seeded.kind,
      data: seeded.data,
    } as Annotation)
  }

  const getPoll = (key: string) => {
    const poll = polls.get(key)
    if (poll === undefined) throw new Error(`no poll ${key}`)
    return poll
  }

  return {
    ctx,
    calls,
    storage,
    annotations,
    addSession: (id: string, fields: Partial<Session> = {}) => {
      const session = makeSession(id, fields)
      sessions.set(id, session)
      return session
    },
    updateSession: (id: string, fields: Partial<Session>) => {
      const previous = sessions.get(id)!
      const session = { ...previous, ...fields }
      sessions.set(id, session)
      send("session.changed", { session, previous })
      return session
    },
    sessionCreated: (session: Session) => send("session.created", { session }),
    // Every `gh`/`git` call whose command line starts with `prefix` gets `reply`; the latest rule wins.
    reply: (prefix: string, reply: Reply | string) =>
      void replies.push({ prefix, reply: typeof reply === "string" ? ok(reply) : reply }),
    seed: (ns: string, sessionId: string, kind: string, data: Json) =>
      void annotations.push({
        id: `a${nextId++}`,
        target: { _tag: "session", sessionId },
        ns,
        kind,
        data,
      } as Annotation),
    emit: (session: Session, event: Record<string, Json>, full?: Record<string, Json>) => {
      const id = `e${nextEvent++}`
      const base = { id, sessionId: session.id, sequence: 0, at: 0 }
      const shown = { ...base, ...event }
      fullEvents.set(id, { ...base, ...(full ?? event) } as unknown as TranscriptEvent)
      send("transcript.event", { session, event: shown as unknown as TranscriptEvent })
    },
    schemas,
    pollKeys: () => [...polls.entries()].filter(([, p]) => !p.stopped).map(([key]) => key),
    pollStopped: (key: string) => polls.get(key)?.stopped ?? true,
    pollEvery: (key: string) => getPoll(key).every,
    // One run of a poll's function, as the scheduler would; the interval it asks for replaces the current one.
    tick: async (key: string) => {
      const poll = getPoll(key)
      const next = await poll.fn()
      if (next !== undefined && next !== null) poll.every = next.every
    },
    callMethod: async <K extends keyof PluginMethods>(id: K, ...[args]: MethodParameters<K>) =>
      (await methods.get(id)!((args ?? null) as Json, {
        caller: { kind: "window" },
        signal: new AbortController().signal,
      })) as MethodResult<K>,
    callMethodAs: async (caller: MethodCaller, id: keyof PluginMethods, args: Json) =>
      methods.get(id)!(args, { caller, signal: new AbortController().signal }),
    beforeSpawn: async (sessionId: string) => {
      const patches = await Promise.all(
        spawns.map((handler) => Promise.resolve(handler({ sessionId, harness: "claude" }))),
      )
      return patches.find((patch): patch is SpawnPatch => patch !== undefined)
    },
    prAnnotations: (sessionId: string, ns = "github") =>
      annotations
        .filter((a) => a.ns === ns && a.kind === "pr" && sessionIdOf(a.target) === sessionId)
        .map((a) => a.data as Record<string, Json>),
  }
}

export const startPlugin = async (start: Start = {}) => {
  const fake = fakeCtx(start)
  await activate(fake.ctx)
  return fake
}
