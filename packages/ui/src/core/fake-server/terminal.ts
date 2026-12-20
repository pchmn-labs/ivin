import { Effect, PubSub, Stream } from "effect"
import { ProjectNotTrusted } from "@ivin/contracts/project"
import { SessionNotFound, WorkingFolderDeleted } from "@ivin/contracts/session"
import { TerminalNotFound, type Terminal, type TerminalOutput } from "@ivin/contracts/terminal"
import type { FakeState, RpcHandlers } from "./state.ts"
import type { FakeTerminals } from "./types.ts"

export const makeTerminal = (state: FakeState) => {
  const { sessions } = state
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
        id: `t${state.nextId++}`,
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
  const handlers = {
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
            id: `t${state.nextId++}`,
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
                _tag: "reset",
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
  } satisfies Partial<RpcHandlers>
  return { handlers, controls: { terminals } }
}
