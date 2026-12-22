import { ProjectRpcs } from "@ivin/contracts/project"
import { SessionRpcs, type WorkingFolderChoice } from "@ivin/contracts/session"
import { TabRpcs } from "@ivin/contracts/tab"
import { TerminalRpcs } from "@ivin/contracts/terminal"
import type { HarnessOutput } from "@ivin/contracts/transcript"
import { Effect, Layer, Stream } from "effect"
import { existsSync, mkdirSync, mkdtempSync, realpathSync, symlinkSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { expect, test, vi } from "vitest"
import { ProjectFileLists } from "../modules/project/usecases/project-file-lists.ts"
import { SessionFileLists } from "../modules/session/usecases/session-file-lists.ts"
import { SessionLanguageServers } from "../modules/session/usecases/session-language-servers.ts"
import { WorktreeCleanup } from "../modules/session/usecases/worktree-cleanup.ts"
import { TerminalLaunchOf } from "../modules/terminal/usecases/terminal-launch.ts"
import { useClonedProjectTemplate } from "./git-fixture.ts"
import { layerPluginDomainServices } from "./handlers/plugin.ts"
import { projectHandlers } from "./handlers/project.ts"
import { sessionHandlers } from "./handlers/session.ts"
import { layerTabCore, tabHandlers } from "./handlers/tab.ts"
import { layerTerminalServices, terminalHandlers } from "./handlers/terminal.ts"
import { type ClientOf, newDatabase, testServerFor } from "./test-server.ts"

const TerminalTestRpcs = ProjectRpcs.merge(SessionRpcs, TabRpcs, TerminalRpcs)
type Client = ClientOf<typeof TerminalTestRpcs>
const layerServices = layerTabCore().pipe(
  Layer.provideMerge(layerTerminalServices),
  Layer.provideMerge(layerPluginDomainServices),
  Layer.provideMerge(
    Layer.mergeAll(
      Layer.succeed(SessionFileLists)({ forget: () => Effect.void }),
      Layer.succeed(SessionLanguageServers)({ release: () => Effect.void }),
      Layer.succeed(ProjectFileLists)({ forget: () => Effect.void }),
    ),
  ),
)
const { withServer: withTestServer } = testServerFor(
  TerminalTestRpcs,
  Layer.mergeAll(projectHandlers, sessionHandlers, tabHandlers, terminalHandlers),
  layerServices,
)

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
  use: (client: Client) => Effect.Effect<A, E, WorktreeCleanup>,
  turns: (typeof turn)[] = [],
) => withTestServer(use, { services, turns })

const clone = useClonedProjectTemplate()
const tempFolder = () => realpathSync(mkdtempSync(join(tmpdir(), "ivin-terminal-")))

const newSession = (client: Client, path: string) =>
  Effect.gen(function* () {
    yield* client["project.open"]({ path })
    const { id } = yield* client["session.create"]({ projectPath: path })
    yield* client["tab.open"]({ sessionId: id })
    return id
  })

const openTerminal = (client: Client, sessionId: string, cols = 80, rows = 24, folder?: string) =>
  client["terminal.open"]({ sessionId, cols, rows, ...(folder === undefined ? {} : { folder }) })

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

test.concurrent("what is typed runs in the session's folder and its output is read back", async () => {
  const folder = tempFolder()
  const { terminal, screen } = await withServer((client) =>
    Effect.gen(function* () {
      const sessionId = yield* newSession(client, folder)
      const terminal = yield* openTerminal(client, sessionId)
      yield* client["terminal.write"]({ terminalId: terminal.id, data: "echo $((40+2)); pwd\n" })
      return { terminal, screen: yield* screenWith(client, terminal.id, /42\r\n.*\r\n/) }
    }),
  )

  expect(terminal).toMatchObject({ folder, projectPath: folder, state: { _tag: "running" } })
  expect(screen).toContain(`42\r\n${folder}\r\n`)
})

test.concurrent("the shell is told which session it belongs to", async () => {
  const folder = tempFolder()
  const screen = await withServer((client) =>
    Effect.gen(function* () {
      const sessionId = yield* newSession(client, folder)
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

test.concurrent("a resize reaches the shell", async () => {
  const folder = tempFolder()
  const screen = await withServer((client) =>
    Effect.gen(function* () {
      const sessionId = yield* newSession(client, folder)
      const terminal = yield* openTerminal(client, sessionId, 80, 24)
      yield* client["terminal.resize"]({ terminalId: terminal.id, cols: 100, rows: 30 })
      yield* client["terminal.write"]({ terminalId: terminal.id, data: "stty size\n" })
      return yield* screenWith(client, terminal.id, /30 100\r\n/)
    }),
  )

  expect(screen).toContain("30 100\r\n")
})

test.concurrent("a terminal keeps the folder it opened in after a cd, and is found again by its session", async () => {
  const folder = tempFolder()
  const { opened, listed } = await withServer((client) =>
    Effect.gen(function* () {
      const sessionId = yield* newSession(client, folder)
      const opened = yield* openTerminal(client, sessionId)
      yield* client["terminal.write"]({ terminalId: opened.id, data: "cd /; echo moved\n" })
      yield* screenWith(client, opened.id, /moved\r\n/)
      return { opened, listed: yield* terminalsOf(client, sessionId) }
    }),
  )

  expect(listed.map((t) => t.id)).toEqual([opened.id])
  expect(listed[0]?.folder).toBe(folder)
})

test.concurrent("closing a terminal ends what runs in it", async ({ expect }) => {
  const folder = tempFolder()
  const { closed, pid } = await withServer((client) =>
    Effect.gen(function* () {
      const sessionId = yield* newSession(client, folder)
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

test.concurrent("closing an idle terminal ends its shell", async () => {
  const folder = tempFolder()
  const { pid, closed } = await withServer((client) =>
    Effect.gen(function* () {
      const sessionId = yield* newSession(client, folder)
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

test.concurrent("a shell that exits leaves its terminal exited, and a restart starts a new one", async () => {
  const folder = tempFolder()
  const { exited, restarted, screen } = await withServer((client) =>
    Effect.gen(function* () {
      const sessionId = yield* newSession(client, folder)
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

test.concurrent("a shell that cannot start gives a failed terminal", async () => {
  const folder = tempFolder()
  const failing = layerServices.pipe(
    Layer.provideMerge(
      Layer.succeed(TerminalLaunchOf)(() => ({ command: "/no/such/shell", args: [], env: {} })),
    ),
  )
  const failed = await withTestServer(
    (client) =>
      Effect.gen(function* () {
        const sessionId = yield* newSession(client, folder)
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

test.concurrent("a rename replaces the process name until it is cleared", async () => {
  const folder = tempFolder()
  const { renamed, cleared } = await withServer((client) =>
    Effect.gen(function* () {
      const sessionId = yield* newSession(client, folder)
      const terminal = yield* openTerminal(client, sessionId)
      const renamed = yield* client["terminal.rename"]({ terminalId: terminal.id, title: "server" })
      const cleared = yield* client["terminal.rename"]({ terminalId: terminal.id, title: null })
      return { renamed, cleared }
    }),
  )

  expect(renamed).toMatchObject({ title: "server", renamed: true })
  expect(cleared).toMatchObject({ title: "sh", renamed: false })
})

test.concurrent("a terminal is refused in a folder outside a trusted project", async () => {
  const folder = tempFolder()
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

test.concurrent("a terminal opens in a folder inside the working folder, and refuses one outside it", async () => {
  const folder = tempFolder()
  mkdirSync(join(folder, "inside"), { recursive: true })
  mkdirSync(join(dirname(folder), "outside-of-folder"), { recursive: true })
  symlinkSync(join(dirname(folder), "outside-of-folder"), join(folder, "escape"))

  const results = await withServer((client) =>
    Effect.gen(function* () {
      const sessionId = yield* newSession(client, folder)
      const opened = yield* openTerminal(client, sessionId, 80, 24, "inside")
      const refused = yield* Effect.forEach(["../outside-of-folder", "escape", "/tmp"], (path) =>
        openTerminal(client, sessionId, 80, 24, path).pipe(Effect.flip),
      )
      const missing = yield* openTerminal(client, sessionId, 80, 24, "nope").pipe(Effect.flip)
      return { opened: opened.folder, refused: refused.map((e) => e._tag), missing: missing._tag }
    }),
  )

  expect(results).toEqual({
    opened: realpathSync(join(folder, "inside")),
    refused: Array(3).fill("PathOutsideWorkingFolder"),
    missing: "TerminalFolderNotFound",
  })
})

test.concurrent("closing a project closes its terminals", async () => {
  const folder = tempFolder()
  const left = await withServer((client) =>
    Effect.gen(function* () {
      const sessionId = yield* newSession(client, folder)
      yield* openTerminal(client, sessionId)
      yield* openTerminal(client, sessionId)
      yield* client["project.close"]({ path: folder })
      return yield* terminalsOf(client, sessionId)
    }),
  )

  expect(left).toEqual([])
})

test.concurrent("archiving a session closes its terminals", async () => {
  const folder = tempFolder()
  const left = await withServer((client) =>
    Effect.gen(function* () {
      const sessionId = yield* newSession(client, folder)
      yield* openTerminal(client, sessionId)
      yield* client["session.archive"]({ sessionId })
      return yield* terminalsOf(client, sessionId)
    }),
  )

  expect(left).toEqual([])
})

const startInWorktree = (client: Client, project: string, workingFolder: WorkingFolderChoice) =>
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

test.concurrent("closing a session's tab closes its terminals and lets its merged worktree go", async () => {
  const { project } = clone()
  const { left, kept } = await withServer(
    (client) =>
      Effect.gen(function* () {
        const session = yield* startInWorktree(client, project, { kind: "new_worktree" })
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
