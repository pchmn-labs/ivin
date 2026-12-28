import { AsyncLocalStorage } from "node:async_hooks"
import { connect, type Socket } from "node:net"

// Kept to erasable TypeScript with no dependency: a mini-app's Node runs this file as it is.

export type IvinPermission =
  | "notify.show"
  | "composer.propose"
  | "sessions.read"
  | "sessions.send"
  | "sessions.create"
  | "tabs.read"
  | "transcript.read"
  | "annotations.read"
  | "annotations.write"
  | "approvals.request"
  | "methods.call"

export interface IvinTheme {
  // Every `--iv-*` custom property of ivin's window, by name, as the window computes it.
  readonly tokens: Readonly<Record<string, string>>
  readonly surface: "flat" | "relief"
  readonly colorScheme: "light" | "dark"
}

// The types below are copies of `@ivin/plugin-api`'s, so that this file needs no dependency.
export type Json =
  | null
  | boolean
  | number
  | string
  | ReadonlyArray<Json>
  | { readonly [key: string]: Json }

export interface UtcDateTime {
  readonly epochMilliseconds: number
}

export type IvinSessionStatus =
  | "preparing_worktree"
  | "working"
  | "waiting"
  | "in_background"
  | "idle"
  | "failed"

export interface IvinPendingMessage {
  readonly id: string
  readonly text: string
  readonly images: ReadonlyArray<{ readonly id: string; readonly number: number }>
}

export interface IvinRelaunchFailure {
  readonly previous: {
    readonly model: string
    readonly effort: string
    readonly permissionMode: string
  }
  readonly message: string
  readonly error: string | null
}

// The first message given to `sessions.create`, which was not sent.
// `error`: as `sessions.send` would have been refused, such as `{ _tag: "HarnessNotInstalled" }`; null for an unexpected failure.
export interface IvinFirstMessageFailure {
  readonly message: string
  readonly error: { readonly _tag: string } | null
}

export interface IvinBackgroundTask {
  readonly taskId: string
  readonly kind: "agent" | "command"
  readonly description: string
  readonly itemId: string
  readonly toolCallId: string
  readonly at: number
}

export interface IvinSession {
  readonly id: string
  // The session it was created from, which may be archived or deleted since; null for any other.
  readonly parentSessionId: string | null
  // A workspace project's is the path of its `.code-workspace` file, not a folder.
  readonly projectPath: string
  readonly workingFolder: string
  readonly inWorktree: boolean
  readonly branch: string | null
  // True once its first message is stored.
  readonly started: boolean
  readonly workingFolderDeleted: boolean
  readonly title: string
  readonly harness: "claude" | "codex" | "acp" | "opencode" | "agy" | "scripted"
  readonly providerSessionId: string | null
  readonly model: string
  readonly effort: string
  readonly permissionMode: string
  readonly relaunchFailure: IvinRelaunchFailure | null
  readonly firstMessageFailure: IvinFirstMessageFailure | null
  readonly pendingMessages: ReadonlyArray<IvinPendingMessage>
  readonly unreadMessages: ReadonlyArray<IvinPendingMessage>
  readonly promptSuggestion: string | null
  readonly status: IvinSessionStatus
  readonly waitingFor: "approval" | "question" | null
  readonly backgroundTasks: ReadonlyArray<IvinBackgroundTask>
  readonly statusChangedAt: UtcDateTime
  readonly unseen: boolean
  readonly createdAt: UtcDateTime
  readonly lastActivityAt: UtcDateTime
  readonly archivedAt: UtcDateTime | null
  readonly lastImageNumber: number
  // The turns the agent has started, 0 before the first.
  readonly turn: number
  // Whether the session has a tab open in ivin's window.
  readonly tabOpen: boolean
}

export interface IvinSessionStatusChange {
  readonly sessionId: string
  readonly title: string
  readonly status: IvinSessionStatus
  readonly projectPath: string
}

// Tell them apart with `"sessionId" in tab`; a page tab's `view` is "<plugin id>/<view name>".
export type IvinTab =
  | { readonly projectPath: string; readonly sessionId: string }
  | { readonly projectPath: string; readonly view: string; readonly params: Json }

// A normalised event of a session's transcript; its other fields depend on `type`.
// A `tool_call` has the `kind` of its tool: `command`, `read`, `edit`, `search`, `skill`, `agent`, `todo` or `other`.
export interface IvinTranscriptEvent {
  readonly type: string
  readonly id: string
  readonly sessionId: string
  readonly sequence: number
  readonly at: UtcDateTime
  readonly [field: string]: Json | UtcDateTime
}

export type IvinAnnotationTarget =
  | { readonly _tag: "session"; readonly sessionId: string }
  | { readonly _tag: "project"; readonly projectPath: string }

export interface IvinAnnotation {
  readonly id: string
  readonly target: IvinAnnotationTarget
  // The mini-app's own is `app.<its folder name>`.
  readonly ns: string
  readonly kind: string
  readonly data: Json
  readonly createdAt: UtcDateTime
  readonly updatedAt: UtcDateTime
}

export type IvinAnnotationRole = "subject" | "related"

export interface IvinPrAnnotationData {
  readonly url: string
  readonly relation: "created" | "referenced" | "reviewed" | "branch"
  readonly role?: IvinAnnotationRole
  readonly title?: string
  readonly state?: "open" | "draft" | "merged" | "closed"
  readonly checks?: "pending" | "passing" | "failing"
  readonly checkCounts?: {
    readonly passed: number
    readonly failed: number
    readonly pending: number
  }
  readonly review?: "approved" | "changes_requested" | "review_required"
  readonly merge?: "ready" | "blocked" | "conflict"
  readonly activityAt?: string
  readonly error?: string
  readonly closes?: ReadonlyArray<string>
  readonly mentions?: ReadonlyArray<string>
  // The branches it merges into and from, without the remote's name.
  readonly base?: string
  readonly head?: string
  // Found from the session's branch or created in the session, whatever its relation became since.
  readonly fromBranch?: boolean
}

export interface IvinIssueAnnotationData {
  readonly url: string
  readonly relation: "created" | "referenced" | "resolved"
  readonly role?: IvinAnnotationRole
  readonly title?: string
  readonly state?: "open" | "completed" | "not_planned"
  readonly activityAt?: string
}

export interface IvinCitationAnnotationData {
  readonly kind: "issue" | "pr"
  readonly number: number
}

export interface IvinAnnotationKinds {
  readonly pr: IvinPrAnnotationData
  readonly issue: IvinIssueAnnotationData
  readonly citation: IvinCitationAnnotationData
}

// The data of a kind ivin defines has that kind's shape; any other kind's is JSON.
export type IvinAnnotationOf<K extends string> = Omit<IvinAnnotation, "data"> & {
  readonly data: K extends keyof IvinAnnotationKinds ? IvinAnnotationKinds[K] : Json
}

export interface IvinApprovalRequest {
  readonly title: string
  readonly detail?: string
  // `deny` marks the choice Escape picks; put the narrowest choice first.
  readonly choices: ReadonlyArray<{
    readonly id: string
    readonly label: string
    readonly deny?: boolean
  }>
}

// Without one, a session starts in the folder ivin's settings choose for a new session.
export type IvinWorkingFolder =
  // `path`: one of a workspace's project folders.
  | { readonly kind: "checkout"; readonly path?: string }
  // `folder`: on a workspace, a worktree of that project folder alone.
  | { readonly kind: "new_worktree"; readonly folder?: string }
  | { readonly kind: "existing_worktree"; readonly path: string }

export interface IvinCommandCall {
  // Aborted when the agent cancels the tool call, or its MCP server closes, while the handler runs.
  readonly signal: AbortSignal
}

export type IvinCommandHandler = (args: unknown, call: IvinCommandCall) => unknown

// The agent tool call a command handler runs in, through every await it starts: its approvals belong to it.
const runningCall = new AsyncLocalStorage<{
  readonly call: string | null
  readonly signal: AbortSignal
}>()

type Unsubscribe = () => void

// `annotations.read`; those of every plugin, mini-app and the CLI: `annotation.ns` says whose.
export interface IvinAnnotationEvents<K extends string = string> {
  // Added, or its data changed; writing the same data again sends nothing. `previous` is null for a new one.
  readonly "annotation.changed": {
    readonly annotation: IvinAnnotationOf<K>
    readonly previous: IvinAnnotationOf<K> | null
  }
  // As it was. Deleting a session sends one per annotation it had.
  readonly "annotation.removed": { readonly annotation: IvinAnnotationOf<K> }
}

// The events of `events.on`, each with the object its handler gets and the permission it needs.
export interface IvinEvents extends IvinAnnotationEvents {
  // `sessions.read`, as are all the `session.` events.
  readonly "session.created": { readonly session: IvinSession }
  // When its first message is stored.
  readonly "session.started": { readonly session: IvinSession }
  readonly "session.changed": { readonly session: IvinSession; readonly previous: IvinSession }
  readonly "session.statusChanged": IvinSessionStatusChange
  readonly "session.archived": { readonly session: IvinSession }
  readonly "session.restored": { readonly session: IvinSession }
  readonly "session.deleted": { readonly sessionId: string }
  // `tabs.read`; selecting a tab sends neither.
  readonly "tab.opened": { readonly tab: IvinTab }
  readonly "tab.closed": { readonly tab: IvinTab }
  // `transcript.read`.
  readonly "transcript.event": {
    readonly session: IvinSession
    readonly event: IvinTranscriptEvent
  }
}

// Each call names the permission of app.json it needs, as `group.call`.
export interface IvinApp {
  // False outside ivin: every call then rejects, and no handler or listener is ever called.
  readonly insideIvin: boolean
  // The project the run acts in (`IVIN_APP_PROJECT`); null for a `background` user mini-app,
  // which acts in every open project. Every call and event covers these projects only.
  readonly projectPath: string | null
  // An in-app notification; `notify.show`.
  readonly notify: (message: string) => Promise<void>
  // Puts `text` in the composer of a session, which the user sends or not; `composer.propose`.
  // Without `sessionId`, ivin picks the most recently active session with an open tab.
  readonly proposeToComposer: (
    text: string,
    options?: { readonly sessionId?: string },
  ) => Promise<{ readonly sessionId: string }>
  readonly events: {
    // Returns a function that stops the handler. Events can be missed, while the mini-app is not
    // connected or when too many wait: read the exact state when it starts.
    readonly on: {
      // Only the transcript events of that `type`; ivin sends the mini-app no other.
      (
        name: "transcript.event",
        filter: { readonly type: string },
        handler: (event: IvinEvents["transcript.event"]) => void,
      ): Unsubscribe
      // Only the annotations of that `kind`; ivin sends the mini-app no other.
      <E extends keyof IvinAnnotationEvents, K extends string>(
        name: E,
        filter: { readonly kind: K },
        handler: (event: IvinAnnotationEvents<K>[E]) => void,
      ): Unsubscribe
      <E extends keyof IvinEvents>(name: E, handler: (event: IvinEvents[E]) => void): Unsubscribe
    }
  }
  readonly sessions: {
    // Archived ones left out; `sessions.read`.
    readonly list: () => Promise<ReadonlyArray<IvinSession>>
    readonly get: (sessionId: string) => Promise<IvinSession | undefined>
    // Sends `text` to the agent; while its turn runs, the message waits as one from the composer.
    // `sessions.send`.
    readonly send: (sessionId: string, text: string) => Promise<IvinSession>
    // Opens its tab at the end of the project's bar and resolves once it exists, before its
    // worktree is ready; `text` is its first message, which `workingFolder` goes with.
    // `projectPath` defaults to the mini-app's.
    // `sessions.create`.
    readonly create: (options?: {
      readonly projectPath?: string
      readonly text?: string
      readonly workingFolder?: IvinWorkingFolder
    }) => Promise<IvinSession>
  }
  // `transcript.read`.
  readonly transcript: {
    // The event as stored; undefined when the transcript no longer holds it.
    readonly getEvent: (eventId: string) => Promise<IvinTranscriptEvent | undefined>
    // In transcript order, archived sessions included; rejects for a session outside the mini-app's projects. The events are shortened as those of `transcript.event` are.
    // A page holds at most 100 events, fewer when they are large: only a null `next` says that it is the last.
    readonly listEvents: (
      sessionId: string,
      options?: {
        readonly type?: string
        // The `next` of the page before; null or absent for the first page.
        readonly after?: number | null
        readonly limit?: number
      },
    ) => Promise<{
      readonly events: ReadonlyArray<IvinTranscriptEvent>
      readonly next: number | null
    }>
  }
  // In the mini-app's own namespace; `annotations.write` for add and remove, `annotations.read` else.
  readonly annotations: {
    readonly add: (
      target: IvinAnnotationTarget,
      annotation: { readonly kind: string; readonly data: Json },
    ) => Promise<IvinAnnotation>
    readonly remove: (id: string) => Promise<void>
    readonly list: (
      target: IvinAnnotationTarget,
      kind?: string,
    ) => Promise<ReadonlyArray<IvinAnnotation>>
    // Every plugin's, mini-app's and the CLI's annotations on the target.
    readonly listAll: (
      target: IvinAnnotationTarget,
      kind?: string,
    ) => Promise<ReadonlyArray<IvinAnnotation>>
  }
  // `approvals.request`: shown in the session's transcript while its agent's turn runs; resolves
  // with the id of the choice picked, or null when no turn runs, it ends first, or the agent
  // cancels the tool call whose handler asked.
  readonly approvals: {
    readonly request: (sessionId: string, request: IvinApprovalRequest) => Promise<string | null>
  }
  // `methods.call`: a plugin's method (`<plugin id>.<name>`) or a mini-app's command, which runs with
  // its owner's permissions; the window's own commands are not reachable.
  // `R` is what the caller expects, not checked. Rejects with an `IvinError` that has a `methodCode`.
  readonly methods: {
    readonly call: <R = Json>(id: string, args?: Json) => Promise<R>
  }
  // Runs when ivin runs the command `id` declared in app.json; its result goes back to the caller.
  // A command declared with an `input` schema is also a tool of the agents of the run's project's
  // sessions, called only while the mini-app runs.
  readonly onCommand: (id: string, handler: IvinCommandHandler) => Unsubscribe
  // Called with the current theme as soon as ivin sends it, then on each change; needs no permission.
  readonly onThemeChanged: (listener: (theme: IvinTheme) => void) => Unsubscribe
  readonly close: () => void
}

export class IvinError extends Error {
  readonly code: number
  // Why a `methods.call` failed: `not_found`, `invalid_args`, `not_permitted`, `timed_out`, `failed`
  // or a code of the method's own, with its details. Undefined for any other call.
  readonly methodCode: string | undefined
  readonly details: Json | undefined
  constructor(
    code: number,
    message: string,
    method?: { readonly code: string; readonly details?: Json },
  ) {
    super(message)
    this.name = "IvinError"
    this.code = code
    this.methodCode = method?.code
    this.details = method?.details
  }
}

export const NOT_IN_IVIN = -32010

interface EventListener {
  // The transcript event type and the annotation kind it wants, null for every one.
  readonly type: string | null
  readonly kind: string | null
  readonly handler: (event: never) => void
}

interface Pending {
  readonly resolve: (value: unknown) => void
  readonly reject: (error: IvinError) => void
}

type Message = {
  readonly jsonrpc?: string
  readonly id?: number | string | null
  readonly method?: string
  readonly params?: unknown
  readonly result?: unknown
  readonly error?: {
    readonly code?: number
    readonly message?: string
    readonly data?: { readonly code: string; readonly details?: Json }
  }
}

const none = () => () => {}

const outside = (): IvinApp => {
  const refuse = () =>
    Promise.reject(
      new IvinError(NOT_IN_IVIN, "Not running inside ivin: IVIN_APP_SOCKET is not set."),
    )
  return {
    insideIvin: false,
    projectPath: null,
    notify: refuse,
    proposeToComposer: refuse,
    events: { on: none },
    sessions: {
      list: refuse,
      get: refuse,
      send: refuse,
      create: refuse,
    },
    transcript: { getEvent: refuse, listEvents: refuse },
    annotations: { add: refuse, remove: refuse, list: refuse, listAll: refuse },
    approvals: { request: refuse },
    methods: { call: refuse },
    onCommand: none,
    onThemeChanged: none,
    close: () => {},
  }
}

// Connects to ivin when the process runs inside it (`IVIN_APP_SOCKET` set), and does nothing otherwise.
export const connectToIvin = (env: NodeJS.ProcessEnv = process.env): IvinApp => {
  const path = env["IVIN_APP_SOCKET"]
  const token = env["IVIN_APP_TOKEN"] ?? ""
  if (path === undefined || path === "") return outside()

  const pending = new Map<number, Pending>()
  const commands = new Map<string, IvinCommandHandler>()
  const themeListeners = new Set<(theme: IvinTheme) => void>()
  const eventListeners = new Map<string, Set<EventListener>>()
  let theme: IvinTheme | null = null
  let nextId = 1
  let closedWith: IvinError | null = null
  let buffer = ""

  const socket: Socket = connect(path)
  socket.setEncoding("utf8")

  const write = (message: object) => {
    if (closedWith === null) socket.write(`${JSON.stringify({ jsonrpc: "2.0", ...message })}\n`)
  }

  const closeWith = (error: IvinError) => {
    if (closedWith !== null) return
    closedWith = error
    for (const { reject } of pending.values()) reject(error)
    pending.clear()
  }

  const request = (method: string, params: object): Promise<unknown> => {
    if (closedWith !== null) return Promise.reject(closedWith)
    const id = nextId++
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject })
      write({ id, method, params })
    })
  }

  // Sent first: the server answers nothing else before it.
  const hello = request("hello", { token })
  hello.catch((error: IvinError) => {
    closeWith(error)
    socket.end()
  })

  // The commands still running, by the id of ivin's request.
  const running = new Map<number | string, AbortController>()

  const answerCommand = async (id: number | string, params: unknown) => {
    const { command, args, call } = (params ?? {}) as {
      command?: string
      args?: unknown
      call?: unknown
    }
    const handler = command === undefined ? undefined : commands.get(command)
    if (handler === undefined) {
      write({ id, error: { code: -32601, message: `No handler for the command ${command}.` } })
      return
    }
    const controller = new AbortController()
    running.set(id, controller)
    const { signal } = controller
    try {
      const result = await runningCall.run(
        { call: typeof call === "string" ? call : null, signal },
        () => handler(args ?? null, { signal }),
      )
      write({ id, result: result === undefined ? null : result })
    } catch (error) {
      write({
        id,
        error: { code: -32000, message: error instanceof Error ? error.message : String(error) },
      })
    } finally {
      running.delete(id)
    }
  }

  const receive = (message: Message) => {
    if (message.method === undefined) {
      if (typeof message.id !== "number") return
      const waiting = pending.get(message.id)
      if (waiting === undefined) return
      pending.delete(message.id)
      if (message.error !== undefined) {
        waiting.reject(
          new IvinError(
            message.error.code ?? -32000,
            message.error.message ?? "ivin refused the call.",
            message.error.data,
          ),
        )
      } else {
        waiting.resolve(message.result)
      }
      return
    }
    if (message.method === "command.run" && message.id !== undefined && message.id !== null) {
      void answerCommand(message.id, message.params)
      return
    }
    if (message.method === "command.cancel") {
      const { id } = (message.params ?? {}) as { id?: number | string }
      if (id !== undefined) running.get(id)?.abort()
      return
    }
    if (message.method === "theme.changed") {
      theme = message.params as IvinTheme
      for (const listener of themeListeners) listener(theme)
      return
    }
    const listeners = eventListeners.get(message.method)
    if (listeners !== undefined && (message.id === undefined || message.id === null)) {
      const { event, annotation } = message.params as {
        event?: { type?: string }
        annotation?: { kind?: string }
      }
      const matching = [...listeners].filter(
        ({ type, kind }) =>
          (type === null || type === event?.type) && (kind === null || kind === annotation?.kind),
      )
      for (const listener of matching) {
        // An earlier handler of this event may have stopped this one.
        if (listeners.has(listener)) listener.handler(message.params as never)
      }
      return
    }
    if (message.id !== undefined && message.id !== null) {
      write({
        id: message.id,
        error: { code: -32601, message: `Unknown method ${message.method}.` },
      })
    }
  }

  socket.on("data", (chunk: string) => {
    buffer += chunk
    let end = buffer.indexOf("\n")
    while (end !== -1) {
      const line = buffer.slice(0, end).trim()
      buffer = buffer.slice(end + 1)
      if (line !== "") {
        try {
          receive(JSON.parse(line) as Message)
        } catch {
          // A line that is not JSON is ignored.
        }
      }
      end = buffer.indexOf("\n")
    }
  })
  socket.on("error", (error) =>
    closeWith(new IvinError(-32011, `The channel to ivin failed: ${error.message}`)),
  )
  socket.on("close", () => closeWith(new IvinError(-32011, "The channel to ivin is closed.")))

  const listen = <A>(set: Set<A>, listener: A) => {
    set.add(listener)
    return () => void set.delete(listener)
  }

  const on = (event: string, { type, kind, handler }: EventListener): Unsubscribe => {
    const listeners = eventListeners.get(event) ?? new Set()
    eventListeners.set(event, listeners)
    const subscribed = () =>
      [...listeners].some((other) => other.type === type && other.kind === kind)
    const params = { event, ...(type !== null && { type }), ...(kind !== null && { kind }) }
    if (!subscribed()) {
      request("events.subscribe", params).catch((error: IvinError) => {
        if (closedWith === null) console.error(`ivin refused ${event}: ${error.message}`)
      })
    }
    const listener = { type, kind, handler }
    listeners.add(listener)
    return () => {
      if (!listeners.delete(listener) || subscribed()) return
      request("events.unsubscribe", params).catch(() => {})
    }
  }

  const missingAsUndefined = (value: unknown) => (value === null ? undefined : value)

  return {
    insideIvin: true,
    projectPath: env["IVIN_APP_PROJECT"] || null,
    notify: (message) => request("notify", { message }).then(() => undefined),
    proposeToComposer: (text, options) =>
      request("composer.propose", {
        text,
        ...(options?.sessionId !== undefined && { sessionId: options.sessionId }),
      }) as Promise<{ sessionId: string }>,
    events: {
      on: (
        name: string,
        filter: { readonly type?: string; readonly kind?: string } | EventListener["handler"],
        handler?: EventListener["handler"],
      ) =>
        typeof filter === "function"
          ? on(name, { type: null, kind: null, handler: filter })
          : on(name, { type: filter.type ?? null, kind: filter.kind ?? null, handler: handler! }),
    },
    sessions: {
      list: () => request("sessions.list", {}) as Promise<ReadonlyArray<IvinSession>>,
      get: (sessionId) =>
        request("sessions.get", { sessionId }).then(missingAsUndefined) as Promise<
          IvinSession | undefined
        >,
      send: (sessionId, text) =>
        request("sessions.send", { sessionId, text }) as Promise<IvinSession>,
      create: (options = {}) => request("sessions.create", options) as Promise<IvinSession>,
    },
    transcript: {
      getEvent: (eventId) =>
        request("transcript.getEvent", { eventId }).then(missingAsUndefined) as Promise<
          IvinTranscriptEvent | undefined
        >,
      listEvents: (sessionId, options = {}) =>
        request("transcript.listEvents", { ...options, sessionId }) as Promise<{
          events: ReadonlyArray<IvinTranscriptEvent>
          next: number | null
        }>,
    },
    annotations: {
      add: (target, { kind, data }) =>
        request("annotations.add", { target, kind, data }) as Promise<IvinAnnotation>,
      remove: (id) => request("annotations.remove", { id }).then(() => undefined),
      list: (target, kind) =>
        request("annotations.list", { target, ...(kind !== undefined && { kind }) }) as Promise<
          ReadonlyArray<IvinAnnotation>
        >,
      listAll: (target, kind) =>
        request("annotations.listAll", {
          target,
          ...(kind !== undefined && { kind }),
        }) as Promise<ReadonlyArray<IvinAnnotation>>,
    },
    approvals: {
      request: async (sessionId, { title, detail, choices }) => {
        const current = runningCall.getStore()
        if (current?.signal.aborted === true) return null
        const answer = await request("approvals.request", {
          ...(current?.call == null ? {} : { call: current.call }),
          sessionId,
          title,
          ...(detail !== undefined && { detail }),
          choices,
        })
        return (answer as { choice: string | null }).choice
      },
    },
    methods: {
      call: <R>(id: string, args: Json = null) =>
        request("methods.call", { method: id, args }) as Promise<R>,
    },
    onCommand: (id, handler) => {
      commands.set(id, handler)
      return () => {
        if (commands.get(id) === handler) commands.delete(id)
      }
    },
    onThemeChanged: (listener) => {
      if (theme !== null) listener(theme)
      return listen(themeListeners, listener)
    },
    close: () => {
      closeWith(new IvinError(-32011, "The channel to ivin is closed."))
      socket.end()
    },
  }
}
