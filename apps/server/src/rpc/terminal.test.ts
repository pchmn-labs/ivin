import type { WorkingFolderChoice } from "@ivin/contracts/session"
import type { HarnessOutput } from "@ivin/contracts/transcript"
import { Effect, Layer, Stream } from "effect"
import { existsSync, mkdtempSync, realpathSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { beforeEach, expect, test, vi } from "vitest"
import { WorktreeCleanup } from "../modules/session/usecases/worktree-cleanup.ts"
import { Terminals } from "../modules/terminal/usecases/terminals.ts"
import { TerminalLaunchOf } from "../modules/terminal/usecases/terminal-launch.ts"
import { useClonedProject } from "./git-fixture.ts"
import { layerServices } from "./handlers.ts"
import { newDatabase, withServer as withTestServer, type Client } from "./test-server.ts"

// Real shells and git: a test takes about a second alone, and the whole suite slows it down.
vi.setConfig({ testTimeout: 30_000 })

const turn: readonly HarnessOutput[] = [
  { type: "status", status: "running", raw: null },
  { type: "assistant_text", text: "Done.", raw: null },
  { type: "status", status: "idle", raw: null },
]

const services = layerServices.pipe(
  Layer.provideMerge(
    Layer.succeed(TerminalLaunchOf)((sessionId) => ({
      command: "/bin/sh",
      args: [],
      env: { PATH: process.env["PATH"] ?? "", PS1: "$ ", IVIN_SESSION_ID: sessionId },
    })),
  ),
)

const withServer = <A, E>(
  use: (client: Client) => Effect.Effect<A, E, WorktreeCleanup | Terminals>,
  turns: (typeof turn)[] = [],
) => withTestServer(use, { services, turns })

const fixture = useClonedProject()
let project = ""
let folder = ""
beforeEach(() => {
  project = fixture.project
  folder = realpathSync(mkdtempSync(join(tmpdir(), "ivin-terminal-")))
})

const newSession = (client: Client, path = folder) =>
  Effect.gen(function* () {
    yield* client["project.open"]({ path })
    const { id } = yield* client["session.create"]({ projectPath: path })
    yield* client["tab.open"]({ sessionId: id })
    return id
  })

const openTerminal = (client: Client, sessionId: string, cols = 80, rows = 24) =>
  client["terminal.open"]({ sessionId, cols, rows })

const screenWith = (client: Client, terminalId: string, expected: RegExp) =>
  client["terminal.output"]({ terminalId }).pipe(
    Stream.scan(
      () => "",
      (screen, event) => (event._tag === "reset" ? event.data : screen + event.data),
    ),
    Stream.filter((screen) => expected.test(screen)),
    Stream.runHead,
    Effect.timeout("10 seconds"),
    Effect.map((screen) => (screen._tag === "Some" ? screen.value : "")),
  )

const terminalsOf = (client: Client, sessionId: string) =>
  client["terminal.watch"]({ sessionId }).pipe(
    Stream.runHead,
    Effect.map((head) => (head._tag === "Some" ? head.value : [])),
  )

const alive = (pid: number) => {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

test("what is typed runs in the session's folder and its output is read back", async () => {
  const { terminal, screen } = await withServer((client) =>
    Effect.gen(function* () {
      const sessionId = yield* newSession(client)
      const terminal = yield* openTerminal(client, sessionId)
      yield* client["terminal.write"]({ terminalId: terminal.id, data: "echo $((40+2)); pwd\n" })
      return { terminal, screen: yield* screenWith(client, terminal.id, /42\r\n.*\r\n/) }
    }),
  )

  expect(terminal).toMatchObject({ folder, projectPath: folder, state: { _tag: "running" } })
  expect(screen).toContain(`42\r\n${folder}\r\n`)
})

test("the shell is told which session it belongs to", async () => {
  const screen = await withServer((client) =>
    Effect.gen(function* () {
      const sessionId = yield* newSession(client)
      const terminal = yield* openTerminal(client, sessionId)
      yield* client["terminal.write"]({
        terminalId: terminal.id,
        data: 'echo "id=$IVIN_SESSION_ID"\n',
      })
      return { sessionId, screen: yield* screenWith(client, terminal.id, /id=[0-9a-f-]{8,}/) }
    }),
  )

  expect(screen.screen).toContain(`id=${screen.sessionId}`)
})

test("a resize reaches the shell", async () => {
  const screen = await withServer((client) =>
    Effect.gen(function* () {
      const sessionId = yield* newSession(client)
      const terminal = yield* openTerminal(client, sessionId, 80, 24)
      yield* client["terminal.resize"]({ terminalId: terminal.id, cols: 100, rows: 30 })
      yield* client["terminal.write"]({ terminalId: terminal.id, data: "stty size\n" })
      return yield* screenWith(client, terminal.id, /30 100\r\n/)
    }),
  )

  expect(screen).toContain("30 100\r\n")
})

test("a terminal keeps the folder it opened in after a cd, and is found again by its session", async () => {
  const { opened, listed } = await withServer((client) =>
    Effect.gen(function* () {
      const sessionId = yield* newSession(client)
      const opened = yield* openTerminal(client, sessionId)
      yield* client["terminal.write"]({ terminalId: opened.id, data: "cd /; echo moved\n" })
      yield* screenWith(client, opened.id, /moved\r\n/)
      return { opened, listed: yield* terminalsOf(client, sessionId) }
    }),
  )

  expect(listed.map((t) => t.id)).toEqual([opened.id])
  expect(listed[0]?.folder).toBe(folder)
})

test("closing a terminal ends what runs in it", async () => {
  const { closed, pid } = await withServer((client) =>
    Effect.gen(function* () {
      const sessionId = yield* newSession(client)
      const terminal = yield* openTerminal(client, sessionId)
      yield* client["terminal.write"]({
        terminalId: terminal.id,
        data: "sh -c 'echo pid=$$; exec sleep 100'\n",
      })
      const screen = yield* screenWith(client, terminal.id, /pid=\d+\r\n/)
      const pid = Number(/pid=(\d+)\r\n/.exec(screen)![1])
      const busy = yield* client["terminal.watch"]({ sessionId }).pipe(
        Stream.filter((terminals) => terminals[0]?.busy === true),
        Stream.runHead,
        Effect.timeout("10 seconds"),
      )
      yield* client["terminal.close"]({ terminalId: terminal.id })
      return { closed: yield* terminalsOf(client, sessionId), pid, busy }
    }),
  )

  expect(pid).toBeGreaterThan(0)
  // Where the shell does not pass the hangup on (dash), the kernel sends it to the job once the shell is gone.
  await expect.poll(() => alive(pid), { timeout: 5_000 }).toBe(false)
  expect(closed).toEqual([])
})

test("closing an idle terminal ends its shell", async () => {
  const { pid, closed } = await withServer((client) =>
    Effect.gen(function* () {
      const sessionId = yield* newSession(client)
      const terminal = yield* openTerminal(client, sessionId)
      yield* client["terminal.write"]({ terminalId: terminal.id, data: "echo shell=$$\n" })
      const screen = yield* screenWith(client, terminal.id, /shell=\d+\r\n/)
      const pid = Number(/shell=(\d+)\r\n/.exec(screen)![1])
      yield* client["terminal.close"]({ terminalId: terminal.id })
      yield* client["terminal.close"]({ terminalId: terminal.id })
      return { pid, closed: alive(pid) }
    }),
  )

  expect(pid).toBeGreaterThan(0)
  expect(closed).toBe(false)
})

test("a shell that exits leaves its terminal exited, and a restart starts a new one", async () => {
  const { exited, restarted, screen } = await withServer((client) =>
    Effect.gen(function* () {
      const sessionId = yield* newSession(client)
      const terminal = yield* openTerminal(client, sessionId)
      yield* client["terminal.write"]({ terminalId: terminal.id, data: "exit 3\n" })
      const exited = yield* client["terminal.watch"]({ sessionId }).pipe(
        Stream.filter((terminals) => terminals[0]?.state._tag === "exited"),
        Stream.runHead,
        Effect.timeout("10 seconds"),
      )
      const restarted = yield* client["terminal.restart"]({
        terminalId: terminal.id,
        cols: 80,
        rows: 24,
      })
      yield* client["terminal.write"]({ terminalId: terminal.id, data: "echo again\n" })
      return { exited, restarted, screen: yield* screenWith(client, terminal.id, /again\r\n/) }
    }),
  )

  expect(exited._tag === "Some" && exited.value[0]?.state).toEqual({ _tag: "exited", code: 3 })
  expect(restarted.state).toEqual({ _tag: "running" })
  expect(screen).not.toContain("exit 3")
})

test("a shell that cannot start gives a failed terminal", async () => {
  const failing = layerServices.pipe(
    Layer.provideMerge(
      Layer.succeed(TerminalLaunchOf)(() => ({ command: "/no/such/shell", args: [], env: {} })),
    ),
  )
  const failed = await withTestServer(
    (client) =>
      Effect.gen(function* () {
        const sessionId = yield* newSession(client)
        yield* openTerminal(client, sessionId)
        return yield* client["terminal.watch"]({ sessionId }).pipe(
          Stream.filter((terminals) => terminals[0]?.state._tag === "failed"),
          Stream.runHead,
          Effect.timeout("10 seconds"),
        )
      }),
    { services: failing },
  )

  expect(failed._tag).toBe("Some")
})

test("a rename replaces the process name until it is cleared", async () => {
  const { renamed, cleared } = await withServer((client) =>
    Effect.gen(function* () {
      const sessionId = yield* newSession(client)
      const terminal = yield* openTerminal(client, sessionId)
      const renamed = yield* client["terminal.rename"]({ terminalId: terminal.id, title: "server" })
      const cleared = yield* client["terminal.rename"]({ terminalId: terminal.id, title: null })
      return { renamed, cleared }
    }),
  )

  expect(renamed).toMatchObject({ title: "server", renamed: true })
  expect(cleared).toMatchObject({ title: "sh", renamed: false })
})

test("a terminal is refused in a folder outside a trusted project", async () => {
  const error = await withTestServer(
    (client) =>
      Effect.gen(function* () {
        const { id } = yield* client["session.create"]({ projectPath: folder })
        return yield* openTerminal(client, id).pipe(Effect.flip)
      }),
    { services, db: newDatabase({ trusted: false }) },
  )

  expect(error._tag).toBe("ProjectNotTrusted")
})

test("closing a project closes its terminals", async () => {
  const left = await withServer((client) =>
    Effect.gen(function* () {
      const sessionId = yield* newSession(client)
      yield* openTerminal(client, sessionId)
      yield* openTerminal(client, sessionId)
      yield* client["project.close"]({ path: folder })
      return yield* terminalsOf(client, sessionId)
    }),
  )

  expect(left).toEqual([])
})

test("archiving a session closes its terminals", async () => {
  const left = await withServer((client) =>
    Effect.gen(function* () {
      const sessionId = yield* newSession(client)
      yield* openTerminal(client, sessionId)
      yield* client["session.archive"]({ sessionId })
      return yield* terminalsOf(client, sessionId)
    }),
  )

  expect(left).toEqual([])
})

// Read from the service: the RPC server acknowledges chunks in step with the client, which a test client does not.
test("a reader too far behind gets the screen again in place of the chunks", async () => {
  const events = await withServer((client) =>
    Effect.gen(function* () {
      const sessionId = yield* newSession(client)
      const terminal = yield* openTerminal(client, sessionId)
      yield* client["terminal.write"]({
        terminalId: terminal.id,
        data: "head -c 3000000 /dev/zero | tr '\\0' x; echo end-$((1+1))\n",
      })
      let stalled = false
      const tags: string[] = []
      const terminals = yield* Terminals
      yield* terminals.output(terminal.id).pipe(
        Stream.tap((event) => {
          tags.push(`${event._tag}:${event.data.length}`)
          if (event._tag !== "data" || stalled) return Effect.void
          stalled = true
          return Effect.sleep("1500 millis")
        }),
        Stream.scan(
          () => "",
          (screen, event) => (event._tag === "reset" ? event.data : screen + event.data),
        ),
        Stream.takeUntil((screen) => /end-2\r\n/.test(screen)),
        Stream.runDrain,
        Effect.timeout("20 seconds"),
      )
      return tags
    }),
  )

  expect(events[0]).toBe("reset:0")
  expect(events.slice(1).some((event) => event.startsWith("reset:"))).toBe(true)
})

const startInWorktree = (client: Client, workingFolder: WorkingFolderChoice) =>
  Effect.gen(function* () {
    yield* client["project.open"]({ path: project })
    const created = yield* client["session.create"]({ projectPath: project })
    yield* client["tab.open"]({ sessionId: created.id })
    return yield* client["session.sendMessage"]({
      sessionId: created.id,
      messageId: crypto.randomUUID(),
      text: "go",
      workingFolder,
    })
  })

test("closing a session's tab closes its terminals and lets its merged worktree go", async () => {
  const { left, kept } = await withServer(
    (client) =>
      Effect.gen(function* () {
        const session = yield* startInWorktree(client, { kind: "new_worktree" })
        yield* openTerminal(client, session.id)
        yield* client["tab.close"]({ sessionId: session.id })
        yield* (yield* WorktreeCleanup).settled
        return {
          left: yield* terminalsOf(client, session.id),
          kept: existsSync(session.workingFolder),
        }
      }),
    [turn],
  )

  expect(left).toEqual([])
  expect(kept).toBe(false)
})
