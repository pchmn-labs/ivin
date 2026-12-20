import { Effect, PubSub, Stream } from "effect"
import { ProjectNotTrusted } from "@ivin/contracts/project"
import { SessionNotFound, WorkingFolderDeleted } from "@ivin/contracts/session"
import {
  TerminalNotFound,
  TerminalRpcs,
  type Terminal,
  type TerminalOutput,
} from "@ivin/contracts/terminal"
import { makeFakeClock, type FakeClock } from "./core.ts"

export interface FakeTerminals {
  // What `terminal.watch` streams for a session, in the order opened.
  readonly list: (sessionId: string) => ReadonlyArray<Terminal>
  // Opens a running terminal for the session, as `terminal.open` does, and streams it.
  readonly add: (
    sessionId: string,
    change?: Partial<Omit<Terminal, "id" | "sessionId">>,
  ) => Terminal
  // Changes a terminal as the server does (its process, its state) and streams it.
  readonly update: (terminalId: string, change: Partial<Omit<Terminal, "id">>) => void
  // Streams output to the terminal's watchers and keeps it for the next one's snapshot.
  readonly output: (terminalId: string, data: string) => void
  // Closes a terminal on the server's side, as a move of the session to another folder does.
  readonly remove: (terminalId: string) => void
  readonly written: Array<{ readonly terminalId: string; readonly data: string }>
  readonly sizes: Array<{
    readonly terminalId: string
    readonly cols: number
    readonly rows: number
  }>
  readonly renames: Array<{ readonly terminalId: string; readonly title: string | null }>
  readonly closed: Array<string>
  readonly restarted: Array<string>
  // Makes `terminal.open` fail with this tag, until null.
  failOpenWith: "WorkingFolderDeleted" | "ProjectNotTrusted" | null
}

export interface FakeTerminalOptions {
  readonly clock?: FakeClock
  readonly sessions?: ReadonlyMap<
    string,
    { readonly projectPath: string; readonly workingFolder: string }
  >
}

export const fakeTerminalSlice = (options: FakeTerminalOptions = {}) => {
  const clock = options.clock ?? makeFakeClock()
  const sessions = options.sessions ?? new Map()
  // Mirrors the server's SCROLLBACK_LIMIT in terminals.ts.
  const FAKE_SCROLLBACK_LIMIT = 2 * 1024 * 1024
  const terminalList = new Map<string, Terminal>()
  const terminalScreens = new Map<string, string>()
  const terminalChanges = Effect.runSync(PubSub.unbounded<string>())
  const terminalOutputs = Effect.runSync(PubSub.unbounded<{ id: string; event: TerminalOutput }>())
  const emitOutput = (id: string, event: TerminalOutput) =>
    Effect.runSync(PubSub.publish(terminalOutputs, { id, event }))
  const terminals: FakeTerminals = {
    list: (sessionId) => [...terminalList.values()].filter((t) => t.sessionId === sessionId),
    add: (sessionId, change) => {
      const session = sessions.get(sessionId)
      const terminal: Terminal = {
        id: `t${clock.nextId()}`,
        sessionId,
        projectPath: session?.projectPath ?? "",
        folder: session?.workingFolder ?? "",
        title: "zsh",
        renamed: false,
        busy: false,
        state: { _tag: "running" },
        ...change,
      }
      terminalList.set(terminal.id, terminal)
      Effect.runSync(PubSub.publish(terminalChanges, sessionId))
      return terminal
    },
    update: (terminalId, change) => {
      const current = terminalList.get(terminalId)
      if (current === undefined) return
      terminalList.set(terminalId, { ...current, ...change })
      Effect.runSync(PubSub.publish(terminalChanges, current.sessionId))
    },
    output: (terminalId, data) => {
      const screen = (terminalScreens.get(terminalId) ?? "") + data
      terminalScreens.set(terminalId, screen.slice(-FAKE_SCROLLBACK_LIMIT))
      emitOutput(terminalId, { _tag: "data", data })
    },
    remove: (terminalId) => {
      const current = terminalList.get(terminalId)
      terminalList.delete(terminalId)
      if (current) Effect.runSync(PubSub.publish(terminalChanges, current.sessionId))
    },
    written: [],
    sizes: [],
    renames: [],
    closed: [],
    restarted: [],
    failOpenWith: null,
  }
  const handlers = TerminalRpcs.of({
    "terminal.open": ({
      sessionId,
      cols,
      rows,
    }: {
      sessionId: string
      cols: number
      rows: number
    }) =>
      Effect.suspend(
        (): Effect.Effect<Terminal, SessionNotFound | WorkingFolderDeleted | ProjectNotTrusted> => {
          const session = sessions.get(sessionId)
          if (session === undefined) return Effect.fail(new SessionNotFound({ sessionId }))
          if (terminals.failOpenWith === "WorkingFolderDeleted")
            return Effect.fail(new WorkingFolderDeleted({ sessionId }))
          if (terminals.failOpenWith === "ProjectNotTrusted")
            return Effect.fail(new ProjectNotTrusted({ path: session.projectPath }))
          const terminal: Terminal = {
            id: `t${clock.nextId()}`,
            sessionId,
            projectPath: session.projectPath,
            folder: session.workingFolder,
            title: "zsh",
            renamed: false,
            busy: false,
            state: { _tag: "running" },
          }
          terminalList.set(terminal.id, terminal)
          terminals.sizes.push({ terminalId: terminal.id, cols, rows })
          Effect.runSync(PubSub.publish(terminalChanges, sessionId))
          return Effect.succeed(terminal)
        },
      ),
    "terminal.restart": ({ terminalId }: { terminalId: string; cols: number; rows: number }) =>
      Effect.suspend(() => {
        const terminal = terminalList.get(terminalId)
        if (terminal === undefined) return Effect.fail(new TerminalNotFound({ terminalId }))
        terminals.restarted.push(terminalId)
        terminalScreens.set(terminalId, "")
        terminals.update(terminalId, { state: { _tag: "running" }, busy: false })
        emitOutput(terminalId, { _tag: "reset", data: "" })
        return Effect.succeed(terminalList.get(terminalId)!)
      }),
    "terminal.write": ({ terminalId, data }: { terminalId: string; data: string }) =>
      Effect.sync(() => void terminals.written.push({ terminalId, data })),
    "terminal.resize": ({
      terminalId,
      cols,
      rows,
    }: {
      terminalId: string
      cols: number
      rows: number
    }) => Effect.sync(() => void terminals.sizes.push({ terminalId, cols, rows })),
    "terminal.rename": ({ terminalId, title }: { terminalId: string; title: string | null }) =>
      Effect.suspend(() => {
        const terminal = terminalList.get(terminalId)
        if (terminal === undefined) return Effect.fail(new TerminalNotFound({ terminalId }))
        terminals.renames.push({ terminalId, title })
        terminals.update(terminalId, { renamed: title !== null, title: title ?? "zsh" })
        return Effect.succeed(terminalList.get(terminalId)!)
      }),
    "terminal.close": ({ terminalId }: { terminalId: string }) =>
      Effect.sync(() => {
        const terminal = terminalList.get(terminalId)
        terminals.closed.push(terminalId)
        terminalList.delete(terminalId)
        if (terminal) Effect.runSync(PubSub.publish(terminalChanges, terminal.sessionId))
      }),
    "terminal.watch": ({ sessionId }: { sessionId: string }) =>
      Stream.unwrap(
        Effect.map(PubSub.subscribe(terminalChanges), (subscription) =>
          Stream.make(terminals.list(sessionId)).pipe(
            Stream.concat(
              Stream.fromSubscription(subscription).pipe(
                Stream.filter((changed) => changed === sessionId),
                Stream.map(() => terminals.list(sessionId)),
              ),
            ),
          ),
        ),
      ),
    "terminal.output": ({ terminalId }: { terminalId: string }) =>
      Stream.unwrap(
        Effect.map(PubSub.subscribe(terminalOutputs), (subscription) =>
          terminalList.has(terminalId)
            ? Stream.make({
                _tag: "reset" as const,
                data: terminalScreens.get(terminalId) ?? "",
              }).pipe(
                Stream.concat(
                  Stream.fromSubscription(subscription).pipe(
                    Stream.filter(({ id }) => id === terminalId),
                    Stream.map(({ event }) => event),
                  ),
                ),
              )
            : Stream.fail(new TerminalNotFound({ terminalId })),
        ),
      ),
  })
  return { group: TerminalRpcs, handlers, controls: { terminals } }
}
