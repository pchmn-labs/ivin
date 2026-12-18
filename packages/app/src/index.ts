import { connect, type Socket } from "node:net"

// Kept to erasable TypeScript with no dependency: a mini-app's Node runs this file as it is.

export type IvinPermission = "notify" | "composer.propose" | "sessions.list"

export interface IvinTheme {
  // Every `--iv-*` custom property of ivin's window, by name, as the window computes it.
  readonly tokens: Readonly<Record<string, string>>
  readonly surface: "flat" | "relief"
  readonly colorScheme: "light" | "dark"
}

export type IvinSessionStatus =
  | "preparing_worktree"
  | "working"
  | "waiting"
  | "in_background"
  | "idle"
  | "failed"

export interface IvinSession {
  readonly id: string
  readonly title: string
  readonly status: IvinSessionStatus
  readonly projectPath: string
  readonly workingFolder: string
}

export interface IvinSessionStatusChange {
  readonly sessionId: string
  readonly title: string
  readonly status: IvinSessionStatus
  readonly projectPath: string
}

export type IvinCommandHandler = (args: unknown) => unknown

export interface IvinApp {
  // False outside ivin: every call then rejects, and no handler or listener is ever called.
  readonly insideIvin: boolean
  // An in-app notification; needs the `notify` permission.
  readonly notify: (message: string) => Promise<void>
  // Puts `text` in the composer of a session of the project, which the user sends or not; needs
  // `composer.propose`. Without `sessionId`, ivin picks the project's most recently active session
  // with an open tab. Resolves with the session's id once ivin has handed the text to its window.
  readonly proposeToComposer: (
    text: string,
    options?: { readonly sessionId?: string },
  ) => Promise<{ readonly sessionId: string }>
  // The project's sessions, archived ones left out; needs `sessions.list`.
  readonly listSessions: () => Promise<ReadonlyArray<IvinSession>>
  // Runs when ivin runs the command `id` declared in app.json; its result goes back to the caller.
  readonly onCommand: (id: string, handler: IvinCommandHandler) => () => void
  // Called with the current theme as soon as ivin sends it, then on each change.
  readonly onThemeChanged: (listener: (theme: IvinTheme) => void) => () => void
  // Needs `sessions.list`.
  readonly onSessionStatusChanged: (
    listener: (change: IvinSessionStatusChange) => void,
  ) => () => void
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

const outside = (): IvinApp => {
  const refuse = () =>
    Promise.reject(
      new IvinError(NOT_IN_IVIN, "Not running inside ivin: IVIN_APP_SOCKET is not set."),
    )
  return {
    insideIvin: false,
    notify: refuse,
    proposeToComposer: refuse,
    listSessions: refuse,
    onCommand: () => () => {},
    onThemeChanged: () => () => {},
    onSessionStatusChanged: () => () => {},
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
  const statusListeners = new Set<(change: IvinSessionStatusChange) => void>()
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

  const answerCommand = async (id: number | string, params: unknown) => {
    const { command, args } = (params ?? {}) as { command?: string; args?: unknown }
    const handler = command === undefined ? undefined : commands.get(command)
    if (handler === undefined) {
      write({ id, error: { code: -32601, message: `No handler for the command ${command}.` } })
      return
    }
    try {
      const result = await handler(args ?? null)
      write({ id, result: result === undefined ? null : result })
    } catch (error) {
      write({
        id,
        error: { code: -32000, message: error instanceof Error ? error.message : String(error) },
      })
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
    if (message.method === "theme.changed") {
      theme = message.params as IvinTheme
      for (const listener of themeListeners) listener(theme)
      return
    }
    if (message.method === "session.statusChanged") {
      for (const listener of statusListeners) listener(message.params as IvinSessionStatusChange)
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

  return {
    insideIvin: true,
    notify: (message) => request("notify", { message }).then(() => undefined),
    proposeToComposer: (text, options) =>
      request("composer.propose", {
        text,
        ...(options?.sessionId !== undefined && { sessionId: options.sessionId }),
      }) as Promise<{ sessionId: string }>,
    listSessions: () => request("sessions.list", {}) as Promise<ReadonlyArray<IvinSession>>,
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
    onSessionStatusChanged: (listener) => listen(statusListeners, listener),
    close: () => {
      closeWith(new IvinError(-32011, "The channel to ivin is closed."))
      socket.end()
    },
  }
}
