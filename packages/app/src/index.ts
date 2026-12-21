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
  | "commands.run"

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
  readonly sessions: {
    // Archived ones left out; `sessions.read`, as are the events below.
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
    readonly onCreated: (listener: (session: IvinSession) => void) => Unsubscribe
    // When its first message is stored.
    readonly onStarted: (listener: (session: IvinSession) => void) => Unsubscribe
    readonly onChanged: (
      listener: (session: IvinSession, previous: IvinSession) => void,
    ) => Unsubscribe
    readonly onStatusChanged: (listener: (change: IvinSessionStatusChange) => void) => Unsubscribe
    readonly onArchived: (listener: (session: IvinSession) => void) => Unsubscribe
    readonly onRestored: (listener: (session: IvinSession) => void) => Unsubscribe
    readonly onDeleted: (listener: (sessionId: string) => void) => Unsubscribe
  }
  // `tabs.read`; selecting a tab fires neither.
  readonly tabs: {
    readonly onOpened: (listener: (tab: IvinTab) => void) => Unsubscribe
    readonly onClosed: (listener: (tab: IvinTab) => void) => Unsubscribe
  }
  // `transcript.read`.
  readonly transcript: {
    readonly onEvent: (
      listener: (session: IvinSession, event: IvinTranscriptEvent) => void,
    ) => Unsubscribe
    // The event as stored; undefined when the transcript no longer holds it.
    readonly getEvent: (eventId: string) => Promise<IvinTranscriptEvent | undefined>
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
  // `commands.run`: a plugin's or a mini-app's command, which runs with its owner's permissions;
  // the window's own commands are not reachable.
  // `R` is what the caller expects, not checked.
  readonly commands: {
    readonly run: <R = Json>(id: string, args?: Json) => Promise<R>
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
  constructor(code: number, message: string) {
    super(message)
    this.name = "IvinError"
    this.code = code
  }
}

export const NOT_IN_IVIN = -32010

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
  readonly error?: { readonly code?: number; readonly message?: string }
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
    sessions: {
      list: refuse,
      get: refuse,
      send: refuse,
      create: refuse,
      onCreated: none,
      onStarted: none,
      onChanged: none,
      onStatusChanged: none,
      onArchived: none,
      onRestored: none,
      onDeleted: none,
    },
    tabs: { onOpened: none, onClosed: none },
    transcript: { onEvent: none, getEvent: refuse },
    annotations: { add: refuse, remove: refuse, list: refuse, listAll: refuse },
    approvals: { request: refuse },
    commands: { run: refuse },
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
  // By event name, each listener taking the notification's params.
  const eventListeners = new Map<string, Set<(params: never) => void>>()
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
      for (const listener of listeners) listener(message.params as never)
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

  // The first listener of an event subscribes the connection to it.
  const on = <P>(event: string, listener: (params: P) => void): Unsubscribe => {
    let set = eventListeners.get(event)
    if (set === undefined) {
      set = new Set()
      eventListeners.set(event, set)
      request("events.subscribe", { event }).catch((error: IvinError) => {
        if (closedWith === null) console.error(`ivin refused ${event}: ${error.message}`)
      })
    }
    return listen(set as Set<(params: P) => void>, listener)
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
    sessions: {
      list: () => request("sessions.list", {}) as Promise<ReadonlyArray<IvinSession>>,
      get: (sessionId) =>
        request("sessions.get", { sessionId }).then(missingAsUndefined) as Promise<
          IvinSession | undefined
        >,
      send: (sessionId, text) =>
        request("sessions.send", { sessionId, text }) as Promise<IvinSession>,
      create: (options = {}) => request("sessions.create", options) as Promise<IvinSession>,
      onCreated: (listener) =>
        on<{ session: IvinSession }>("session.created", ({ session }) => listener(session)),
      onStarted: (listener) =>
        on<{ session: IvinSession }>("session.started", ({ session }) => listener(session)),
      onChanged: (listener) =>
        on<{ session: IvinSession; previous: IvinSession }>(
          "session.changed",
          ({ session, previous }) => listener(session, previous),
        ),
      onStatusChanged: (listener) => on("session.statusChanged", listener),
      onArchived: (listener) =>
        on<{ session: IvinSession }>("session.archived", ({ session }) => listener(session)),
      onRestored: (listener) =>
        on<{ session: IvinSession }>("session.restored", ({ session }) => listener(session)),
      onDeleted: (listener) =>
        on<{ sessionId: string }>("session.deleted", ({ sessionId }) => listener(sessionId)),
    },
    tabs: {
      onOpened: (listener) => on<{ tab: IvinTab }>("tab.opened", ({ tab }) => listener(tab)),
      onClosed: (listener) => on<{ tab: IvinTab }>("tab.closed", ({ tab }) => listener(tab)),
    },
    transcript: {
      onEvent: (listener) =>
        on<{ session: IvinSession; event: IvinTranscriptEvent }>(
          "transcript.event",
          ({ session, event }) => listener(session, event),
        ),
      getEvent: (eventId) =>
        request("transcript.getEvent", { eventId }).then(missingAsUndefined) as Promise<
          IvinTranscriptEvent | undefined
        >,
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
    commands: {
      run: <R>(id: string, args: Json = null) =>
        request("commands.run", { command: id, args }) as Promise<R>,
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
