import { MiniAppRpcs } from "@ivin/contracts/mini-app"
import { ProjectRpcs } from "@ivin/contracts/project"
import { SessionRpcs, type WorkingFolderChoice } from "@ivin/contracts/session"
import { TabRpcs } from "@ivin/contracts/tab"
import { type HarnessOutput, TranscriptRpcs } from "@ivin/contracts/transcript"
import { WorktreeRpcs } from "@ivin/contracts/worktree"
import type { ScriptedElement, StartInput } from "@ivin/harness"
import { Effect, Fiber, Layer, Stream } from "effect"
import { execFileSync } from "node:child_process"
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { beforeEach, expect, test, vi } from "vitest"
import { layerFsMiniAppFiles } from "../modules/mini-app/adapters/fs-mini-app-files.ts"
import { MiniAppLauncher } from "../modules/mini-app/usecases/mini-app-launcher.ts"
import { commit, git, useClonedProject } from "./git-fixture.ts"
import { layerMiniAppServices as layerServices, miniAppHandlers } from "./handlers/mini-app.ts"
import { projectHandlers } from "./handlers/project.ts"
import { sessionHandlers } from "./handlers/session.ts"
import { tabHandlers } from "./handlers/tab.ts"
import { transcriptHandlers } from "./handlers/transcript.ts"
import { worktreeHandlers } from "./handlers/worktree.ts"
import { type ClientOf, testServerFor } from "./test-server.ts"
import { forkWatch, until } from "./test-waits.ts"

const SessionWorkingFolderRpcs = MiniAppRpcs.merge(
  ProjectRpcs,
  SessionRpcs,
  TabRpcs,
  TranscriptRpcs,
  WorktreeRpcs,
)
type Client = ClientOf<typeof SessionWorkingFolderRpcs>
const { withServer: withTestServer } = testServerFor(
  SessionWorkingFolderRpcs,
  Layer.mergeAll(
    miniAppHandlers,
    projectHandlers,
    sessionHandlers,
    tabHandlers,
    transcriptHandlers,
    worktreeHandlers,
  ),
  layerServices,
)

// Real git: over 1 s when the suite runs other git tests beside it.
vi.setConfig({ testTimeout: 5000 })

const turn: readonly HarnessOutput[] = [
  { type: "status", status: "running", raw: null },
  { type: "assistant_text", text: "Done.", raw: null },
  { type: "status", status: "idle", raw: null },
]

// The local main is behind origin.
const fixture = useClonedProject(({ upstream }) => {
  commit(upstream, "ahead.txt")
  git(upstream, "push", "--quiet", "origin", "main")
})
let root = ""
let project = ""
beforeEach(() => {
  root = fixture.root
  project = fixture.project
})

const withServer = <A, E>(
  starts: StartInput[],
  use: (client: Client) => Effect.Effect<A, E>,
  turns: readonly (readonly ScriptedElement[])[] = [turn],
  closed: string[] = [],
) => withTestServer(use, { turns, scripted: { starts, closed, reportSession: true } })

const itemsOf = (client: Client, sessionId: string) =>
  client["transcript.getItems"]({ sessionId, position: null, before: 100, after: 0 }).pipe(
    Effect.map((page) => page.items),
  )

test("a checkout session runs in the project folder, on the checkout's branch", async () => {
  const starts: StartInput[] = []
  const { created, sent, items } = await withServer(starts, (client) =>
    Effect.gen(function* () {
      const created = yield* client["session.create"]({ projectPath: project })
      const sent = yield* client["session.sendMessage"]({
        sessionId: created.id,
        messageId: "m1",
        text: "go",
        workingFolder: { kind: "checkout" },
      })
      return { created, sent, items: yield* itemsOf(client, created.id) }
    }),
  )

  expect(created).toMatchObject({
    workingFolder: project,
    inWorktree: false,
    branch: "main",
    started: false,
  })
  expect(sent.started).toBe(true)
  expect(starts.map((s) => s.cwd)).toEqual([project])
  expect(items.map((i) => i.type)).not.toContain("working_folder")
})

const sendFirst = (client: Client, sessionId: string, workingFolder: WorkingFolderChoice) =>
  client["session.sendMessage"]({ sessionId, messageId: "m1", text: "go", workingFolder })

test("a new worktree session gets a generated branch under .worktrees/, from origin's fresh default branch", async () => {
  const starts: StartInput[] = []
  const { sent, items } = await withServer(starts, (client) =>
    Effect.gen(function* () {
      const created = yield* client["session.create"]({ projectPath: project })
      const sent = yield* sendFirst(client, created.id, { kind: "new_worktree" })
      return { sent, items: yield* itemsOf(client, created.id) }
    }),
  )

  const branch = `ivin/${sent.id.slice(0, 8)}`
  const path = join(project, ".worktrees", `ivin-${sent.id.slice(0, 8)}`)
  expect(sent).toMatchObject({ workingFolder: path, inWorktree: true, branch, started: true })
  expect(starts.map((s) => s.cwd)).toEqual([path])
  expect(existsSync(join(path, "ahead.txt"))).toBe(true)
  expect(existsSync(join(project, "ahead.txt"))).toBe(false)
  expect(git(path, "branch", "--show-current")).toBe(branch)
  expect(git(project, "worktree", "list", "--porcelain")).toContain(`worktree ${path}`)
  expect(items.slice(0, 2)).toMatchObject([
    { type: "working_folder", path, branch, inWorktree: true, cause: "creation" },
    { type: "message", role: "user", text: "go" },
  ])
})

const writeIn = (folder: string, path: string, text: string) => {
  mkdirSync(join(folder, path, ".."), { recursive: true })
  writeFileSync(join(folder, path), text)
}

const newWorktreeOf = (client: Client) =>
  Effect.gen(function* () {
    const created = yield* client["session.create"]({ projectPath: project })
    return (yield* sendFirst(client, created.id, { kind: "new_worktree" })).workingFolder
  })

test("without a .worktreeinclude, a new worktree gets none of the project folder's ignored files", async () => {
  writeFileSync(join(project, ".git", "info", "exclude"), ".env\n")
  writeIn(project, ".env", "SECRET=1")

  const path = await withServer([], newWorktreeOf)

  expect(existsSync(join(path, ".env"))).toBe(false)
})

test("a new worktree gets the ignored files .worktreeinclude lists, inside ignored folders too, never replacing one", async () => {
  writeFileSync(
    join(project, ".git", "info", "exclude"),
    ".env*\nconfig/\nnode_modules/\n.worktrees/\n",
  )
  writeIn(project, ".worktreeinclude", "# local files\n.env*\nconfig/local.json\nlisted.txt\n")
  commit(fixture.upstream, ".env.example", "TRACKED=1")
  git(fixture.upstream, "push", "--quiet", "origin", "main")
  writeIn(project, ".env.example", "LOCAL=1")
  writeIn(project, ".env", "SECRET=1")
  writeIn(project, "apps/server/.env.local", "PORT=2")
  writeIn(project, "config/local.json", "{}")
  writeIn(project, "config/other.json", "{}")
  writeIn(project, "listed.txt", "untracked, not ignored")
  const earlier = join(project, ".worktrees", "earlier")
  git(project, "worktree", "add", "--quiet", "-b", "earlier", earlier)
  writeIn(earlier, ".env.other", "other")

  const path = await withServer([], newWorktreeOf)

  expect(readFileSync(join(path, ".env"), "utf8")).toBe("SECRET=1")
  expect(readFileSync(join(path, "apps/server/.env.local"), "utf8")).toBe("PORT=2")
  expect(readFileSync(join(path, "config/local.json"), "utf8")).toBe("{}")
  expect(readFileSync(join(path, ".env.example"), "utf8")).toBe("TRACKED=1")
  expect(existsSync(join(path, "config/other.json"))).toBe(false)
  expect(existsSync(join(path, "listed.txt"))).toBe(false)
  expect(existsSync(join(path, ".worktrees"))).toBe(false)
})

test("a session is preparing its new worktree before it works", async () => {
  const statuses = await withServer([], (client) =>
    Effect.gen(function* () {
      const created = yield* client["session.create"]({ projectPath: project })
      const watching = yield* forkWatch(
        client["session.watch"]({ projectPath: project }),
        (stream) =>
          stream.pipe(
            Stream.filter((change) => change._tag === "changed"),
            Stream.map((change) => change.session),
            Stream.map((session) => session.status),
            Stream.takeUntil((status) => status === "working"),
            Stream.runCollect,
          ),
      )
      yield* sendFirst(client, created.id, { kind: "new_worktree" })
      return yield* Fiber.join(watching)
    }),
  )

  expect(statuses).toContain("preparing_worktree")
  expect(statuses.indexOf("preparing_worktree")).toBeLessThan(statuses.indexOf("working"))
})

test("a worktree that git cannot create stores git's error, and no run starts", async () => {
  const starts: StartInput[] = []
  const { error, session, items } = await withServer(starts, (client) =>
    Effect.gen(function* () {
      const created = yield* client["session.create"]({ projectPath: project })
      const target = join(project, ".worktrees", `ivin-${created.id.slice(0, 8)}`)
      execFileSync("mkdir", ["-p", target])
      writeFileSync(join(target, "in-the-way.txt"), "")
      const error = yield* Effect.flip(sendFirst(client, created.id, { kind: "new_worktree" }))
      const [session] = yield* client["session.list"]({ projectPath: project })
      return { error, session, items: yield* itemsOf(client, created.id) }
    }),
  )

  expect(error).toMatchObject({ _tag: "WorktreeNotCreated", reason: "git" })
  expect(starts).toEqual([])
  expect(session).toMatchObject({ workingFolder: project, started: false, status: "failed" })
  expect(items).toMatchObject([
    { type: "error", message: expect.stringContaining("already exists") },
  ])
})

test("the project lists its worktrees, without its checkout, and what a new one starts from", async () => {
  const path = join(project, ".worktrees", "docs-adr")
  git(project, "worktree", "add", "--quiet", "-b", "docs/adr", path)
  const { worktrees, base } = await withServer([], (client) =>
    Effect.gen(function* () {
      return {
        worktrees: yield* client["worktree.list"]({ projectPath: project }),
        base: yield* client["worktree.newBase"]({ projectPath: project }),
      }
    }),
  )

  expect(worktrees).toEqual([{ path, branch: "docs/adr" }])
  expect(base).toBe("origin/main")
})

test("a session started in an existing worktree runs there, on its branch", async () => {
  const path = join(project, ".worktrees", "docs-adr")
  git(project, "worktree", "add", "--quiet", "-b", "docs/adr", path)
  const starts: StartInput[] = []
  const { sent, items } = await withServer(starts, (client) =>
    Effect.gen(function* () {
      const created = yield* client["session.create"]({ projectPath: project })
      const sent = yield* sendFirst(client, created.id, { kind: "existing_worktree", path })
      return { sent, items: yield* itemsOf(client, created.id) }
    }),
  )

  expect(sent).toMatchObject({ workingFolder: path, inWorktree: true, branch: "docs/adr" })
  expect(starts.map((s) => s.cwd)).toEqual([path])
  expect(items[0]).toMatchObject({ type: "working_folder", path, cause: "choice" })
})

test("a folder that is not one of the project's worktrees is refused, and no run starts", async () => {
  const starts: StartInput[] = []
  const error = await withServer(starts, (client) =>
    Effect.gen(function* () {
      const created = yield* client["session.create"]({ projectPath: project })
      return yield* Effect.flip(
        sendFirst(client, created.id, { kind: "existing_worktree", path: root }),
      )
    }),
  )

  expect(error).toMatchObject({ _tag: "WorktreeNotCreated", reason: "not_a_worktree" })
  expect(starts).toEqual([])
})

test("a session outside a git repository has no branch, and its project no worktree, checkout status or branch", async () => {
  const folder = join(root, "plain")
  execFileSync("mkdir", [folder])
  const { created, worktrees, base, status, branches } = await withServer([], (client) =>
    Effect.gen(function* () {
      return {
        created: yield* client["session.create"]({ projectPath: folder }),
        worktrees: yield* client["worktree.list"]({ projectPath: folder }),
        base: yield* client["worktree.newBase"]({ projectPath: folder }),
        status: yield* client["worktree.checkoutStatus"]({ projectPath: folder }),
        branches: yield* client["worktree.listBranches"]({ projectPath: folder }).pipe(
          Stream.runCollect,
        ),
      }
    }),
  )

  expect(created).toMatchObject({ workingFolder: folder, branch: null, inWorktree: false })
  expect(worktrees).toEqual([])
  expect(base).toBeNull()
  expect(status).toBeNull()
  expect([...branches].every((list) => list.branches.length === 0)).toBe(true)
})

const sessionOf = (client: Client, sessionId: string) =>
  client["session.list"]({ projectPath: project }).pipe(
    Effect.map((sessions) => sessions.find((s) => s.id === sessionId)!),
  )

const untilStatus = (client: Client, sessionId: string, status: string) =>
  until(sessionOf(client, sessionId), (session) => session.status === status)

const send = (client: Client, sessionId: string, messageId: string) =>
  client["session.sendMessage"]({ sessionId, messageId, text: "go" }).pipe(
    Effect.andThen(untilStatus(client, sessionId, "idle")),
  )

const toolTurn = (
  calls: readonly { name: string; input: unknown; output: string; isError?: boolean }[],
): ScriptedElement[] => [
  { type: "status", status: "running", raw: null },
  ...calls.flatMap((call, index): ScriptedElement[] => [
    { type: "tool_call", toolCallId: `t${index}`, name: call.name, input: call.input, raw: null },
    {
      type: "tool_result",
      toolCallId: `t${index}`,
      output: call.output,
      isError: call.isError ?? false,
      raw: null,
    },
  ]),
  { type: "assistant_text", text: "Done.", raw: null },
  { type: "status", status: "idle", raw: null },
]

// Outputs as recorded in packages/harness/src/modules/claude/rules/fixtures/.
const enterWorktree = (path: string) =>
  toolTurn([
    {
      name: "EnterWorktree",
      input: { name: "try-adopt" },
      output: `Created worktree at “${path}” on branch “worktree-try-adopt”. The session is now working in the worktree. Use ExitWorktree to leave mid-session, or exit the session to be prompted.`,
    },
  ])
const exitWorktree = (path: string, back: string) =>
  toolTurn([
    {
      name: "ExitWorktree",
      input: { action: "keep" },
      output: `Exited worktree. Your work is preserved at “${path}” on branch “worktree-try-adopt”. Session is now back in “${back}”.`,
    },
  ])

test("EnterWorktree moves the session to the worktree at once, and the next turn resumes there", async () => {
  const path = join(project, ".claude", "worktrees", "try-adopt")
  git(project, "worktree", "add", "--quiet", "-b", "worktree-try-adopt", path)
  const starts: StartInput[] = []
  const closed: string[] = []
  const { moved, items, sessionId, closedBeforeShutdown } = await withServer(
    starts,
    (client) =>
      Effect.gen(function* () {
        const created = yield* client["session.create"]({ projectPath: project })
        yield* send(client, created.id, "m1")
        const moved = yield* sessionOf(client, created.id)
        yield* send(client, created.id, "m2")
        return {
          moved,
          items: yield* itemsOf(client, created.id),
          sessionId: created.id,
          closedBeforeShutdown: [...closed],
        }
      }),
    [enterWorktree(path), turn],
    closed,
  )

  expect(moved).toMatchObject({
    workingFolder: path,
    inWorktree: true,
    branch: "worktree-try-adopt",
  })
  expect(items.filter((i) => i.type === "working_folder")).toMatchObject([
    { path, inWorktree: true, branch: "worktree-try-adopt", cause: "adoption" },
  ])
  expect(starts).toMatchObject([
    { cwd: project, providerSessionId: null },
    { cwd: path, providerSessionId: `scripted-${sessionId}` },
  ])
  expect(closedBeforeShutdown).toEqual([sessionId])
})

test("ExitWorktree moves the session back to the checkout", async () => {
  const path = join(project, ".claude", "worktrees", "try-adopt")
  git(project, "worktree", "add", "--quiet", "-b", "worktree-try-adopt", path)
  const starts: StartInput[] = []
  const { back, items } = await withServer(
    starts,
    (client) =>
      Effect.gen(function* () {
        const created = yield* client["session.create"]({ projectPath: project })
        yield* send(client, created.id, "m1")
        yield* send(client, created.id, "m2")
        return {
          back: yield* sessionOf(client, created.id),
          items: yield* itemsOf(client, created.id),
        }
      }),
    [enterWorktree(path), exitWorktree(path, project)],
  )

  expect(back).toMatchObject({ workingFolder: project, inWorktree: false, branch: "main" })
  expect(items.filter((i) => i.type === "working_folder")).toMatchObject([
    { path, cause: "adoption" },
    { path: project, inWorktree: false, branch: "main", cause: "adoption" },
  ])
  expect(starts.map((s) => s.cwd)).toEqual([project, path])
})

test("a worktree the agent creates with git worktree add moves the session once the agent works in it", async () => {
  const path = join(project, ".worktrees", "try-adopt")
  const add = "git worktree add .worktrees/try-adopt -b try/adopt"
  const starts: StartInput[] = []
  const { beforeEntering, entered } = await withServer(
    starts,
    (client) =>
      Effect.gen(function* () {
        const created = yield* client["session.create"]({ projectPath: project })
        yield* client["session.sendMessage"]({
          sessionId: created.id,
          messageId: "m1",
          text: "go",
        })
        yield* untilStatus(client, created.id, "waiting")
        // The approval holds the turn while git creates the worktree, as the real command would.
        git(project, "worktree", "add", "--quiet", "-b", "try/adopt", path)
        yield* client["session.answerApproval"]({
          sessionId: created.id,
          requestId: "r1",
          allow: true,
        })
        yield* untilStatus(client, created.id, "idle")
        const beforeEntering = yield* sessionOf(client, created.id)
        yield* send(client, created.id, "m2")
        return { beforeEntering, entered: yield* sessionOf(client, created.id) }
      }),
    [
      [
        { type: "status", status: "running", raw: null },
        { type: "tool_call", toolCallId: "t1", name: "Bash", input: { command: add }, raw: null },
        {
          type: "approval_request",
          requestId: "r1",
          toolCallId: "t1",
          name: "Bash",
          input: { command: add },
          raw: null,
        },
        {
          type: "tool_result",
          toolCallId: "t1",
          output: "Preparing worktree (new branch 'try/adopt')\nHEAD is now at 85e6a78 init",
          isError: false,
          raw: null,
        },
        { type: "status", status: "idle", raw: null },
      ],
      toolTurn([
        {
          name: "Bash",
          input: { command: "cd .worktrees/try-adopt && git branch --show-current" },
          output: "try/adopt",
        },
      ]),
    ],
  )

  expect(beforeEntering).toMatchObject({ workingFolder: project })
  expect(entered).toMatchObject({ workingFolder: path, inWorktree: true, branch: "try/adopt" })
  expect(starts.map((s) => s.cwd)).toEqual([project])
})

test("a command that runs in a worktree that existed before the run moves the checkout session there", async () => {
  const path = join(project, ".worktrees", "earlier")
  git(project, "worktree", "add", "--quiet", "-b", "earlier", path)
  const { session, items } = await withServer(
    [],
    (client) =>
      Effect.gen(function* () {
        const created = yield* client["session.create"]({ projectPath: project })
        yield* send(client, created.id, "m1")
        return {
          session: yield* sessionOf(client, created.id),
          items: yield* itemsOf(client, created.id),
        }
      }),
    [
      toolTurn([
        { name: "Bash", input: { command: "cd .worktrees/earlier && git status" }, output: "ok" },
      ]),
    ],
  )

  expect(session).toMatchObject({ workingFolder: path, inWorktree: true, branch: "earlier" })
  expect(items.filter((i) => i.type === "working_folder")).toMatchObject([
    { path, cause: "adoption" },
  ])
})

test("a command that only lists the worktrees, and a file read in one that existed before the run, move nothing", async () => {
  const path = addWorktree("earlier")
  const session = await withServer(
    [],
    (client) =>
      Effect.gen(function* () {
        const created = yield* client["session.create"]({ projectPath: project })
        yield* send(client, created.id, "m1")
        return yield* sessionOf(client, created.id)
      }),
    [
      toolTurn([
        { name: "Bash", input: { command: "git worktree list" }, output: "ok" },
        { name: "Read", input: { file_path: join(path, "first.txt") }, output: "ok" },
      ]),
    ],
  )

  expect(session).toMatchObject({ workingFolder: project, inWorktree: false })
})

test("a git worktree add that failed moves nothing", async () => {
  const starts: StartInput[] = []
  const { session, items } = await withServer(
    starts,
    (client) =>
      Effect.gen(function* () {
        const created = yield* client["session.create"]({ projectPath: project })
        yield* send(client, created.id, "m1")
        yield* send(client, created.id, "m2")
        return {
          session: yield* sessionOf(client, created.id),
          items: yield* itemsOf(client, created.id),
        }
      }),
    [
      toolTurn([
        {
          name: "Bash",
          input: { command: "git worktree add .worktrees/again -b main && cd .worktrees/again" },
          output:
            "Exit code 255\nPreparing worktree (new branch 'main')\nfatal: a branch named 'main' already exists",
          isError: true,
        },
        { name: "Bash", input: { command: "cd .worktrees/again && ls" }, output: "" },
      ]),
      turn,
    ],
  )

  expect(session).toMatchObject({ workingFolder: project, inWorktree: false })
  expect(items.map((i) => i.type)).not.toContain("working_folder")
  expect(starts.map((s) => s.cwd)).toEqual([project])
})

const startInWorktree = (client: Client, path: string) =>
  Effect.gen(function* () {
    yield* client["project.open"]({ path: project })
    const created = yield* client["session.create"]({ projectPath: project })
    yield* sendFirst(client, created.id, { kind: "existing_worktree", path })
    return created.id
  })

const addWorktree = (name: string) => {
  const path = join(project, ".worktrees", name)
  git(project, "worktree", "add", "--quiet", "-b", name, path)
  return path
}

test("a worktree removed from outside marks its session when its tab opens or its project's tabs are listed", async () => {
  for (const trigger of ["tab.open", "tab.list"] as const) {
    const path = addWorktree(`gone-${trigger.slice(4)}`)
    const session = await withServer([], (client) =>
      Effect.gen(function* () {
        const sessionId = yield* startInWorktree(client, path)
        yield* client["tab.open"]({ sessionId })
        expect((yield* sessionOf(client, sessionId))?.workingFolderDeleted).toBe(false)
        git(project, "worktree", "remove", "--force", path)
        if (trigger === "tab.open") yield* client["tab.open"]({ sessionId })
        else yield* client["tab.list"]({ projectPath: project })
        return yield* sessionOf(client, sessionId)
      }),
    )

    expect(session).toMatchObject({ workingFolderDeleted: true, workingFolder: path })
  }
})

test("a session whose worktree folder was deleted refuses messages, and keeps its transcript", async () => {
  const path = addWorktree("gone")
  const starts: StartInput[] = []
  const { error, session, items } = await withServer(starts, (client) =>
    Effect.gen(function* () {
      const sessionId = yield* startInWorktree(client, path)
      rmSync(path, { recursive: true, force: true })
      const error = yield* Effect.flip(
        client["session.sendMessage"]({ sessionId, messageId: "m2", text: "again" }),
      )
      return {
        error,
        session: yield* sessionOf(client, sessionId),
        items: yield* itemsOf(client, sessionId),
      }
    }),
  )

  expect(error).toMatchObject({ _tag: "WorkingFolderDeleted" })
  expect(session?.workingFolderDeleted).toBe(true)
  expect(starts).toHaveLength(1)
  expect(items.map((i) => i.type)).toEqual(["working_folder", "message", "message"])
})

const pickAfterDeletion = (choice: (sessionId: string) => WorkingFolderChoice) => {
  const path = addWorktree("gone")
  const starts: StartInput[] = []
  const closed: string[] = []
  return withServer(
    starts,
    (client) =>
      Effect.gen(function* () {
        const sessionId = yield* startInWorktree(client, path)
        git(project, "worktree", "remove", "--force", path)
        yield* client["tab.open"]({ sessionId })
        const picked = yield* client["session.pickWorkingFolder"]({
          sessionId,
          workingFolder: choice(sessionId),
        })
        yield* client["session.sendMessage"]({ sessionId, messageId: "m2", text: "again" })
        const items = yield* itemsOf(client, sessionId)
        return { sessionId, picked, starts, closed, items }
      }),
    [turn, turn],
    closed,
  )
}

test("picking the checkout moves the session there, and the next message resumes the agent in it", async () => {
  const { sessionId, picked, starts, closed, items } = await pickAfterDeletion(() => ({
    kind: "checkout",
  }))

  expect(picked).toMatchObject({
    workingFolder: project,
    inWorktree: false,
    branch: "main",
    workingFolderDeleted: false,
  })
  expect(closed).toContain(sessionId)
  expect(starts.map((s) => s.cwd)).toEqual([join(project, ".worktrees", "gone"), project])
  expect(starts[1]?.providerSessionId).toBe(`scripted-${sessionId}`)
  expect(items.filter((i) => i.type === "working_folder").at(-1)).toMatchObject({
    path: project,
    inWorktree: false,
    branch: "main",
    cause: "pick",
  })
})

test("picking an existing worktree moves the session there", async () => {
  const other = addWorktree("other")
  const { picked, starts, items } = await pickAfterDeletion(() => ({
    kind: "existing_worktree",
    path: other,
  }))

  expect(picked).toMatchObject({
    workingFolder: other,
    inWorktree: true,
    branch: "other",
    workingFolderDeleted: false,
  })
  expect(starts.at(-1)?.cwd).toBe(other)
  expect(items.filter((i) => i.type === "working_folder").at(-1)).toMatchObject({
    path: other,
    cause: "pick",
  })
})

test("picking a folder that is not one of the project's worktrees keeps the session marked", async () => {
  const path = addWorktree("gone")
  const { error, session } = await withServer([], (client) =>
    Effect.gen(function* () {
      const sessionId = yield* startInWorktree(client, path)
      git(project, "worktree", "remove", "--force", path)
      yield* client["tab.open"]({ sessionId })
      const error = yield* Effect.flip(
        client["session.pickWorkingFolder"]({
          sessionId,
          workingFolder: { kind: "existing_worktree", path },
        }),
      )
      return { error, session: yield* sessionOf(client, sessionId) }
    }),
  )

  expect(error).toMatchObject({ _tag: "WorktreeNotCreated", reason: "not_a_worktree" })
  expect(session?.workingFolderDeleted).toBe(true)
})

test("a session whose own new worktree was deleted gets another new worktree, on a branch of its own, and preparing it ends no turn", async () => {
  const starts: StartInput[] = []
  const { sessionId, picked, status, items } = await withServer(starts, (client) =>
    Effect.gen(function* () {
      yield* client["project.open"]({ path: project })
      const created = yield* client["session.create"]({ projectPath: project })
      const first = yield* sendFirst(client, created.id, { kind: "new_worktree" })
      yield* until(sessionOf(client, created.id), (s) => s.status === "idle" && s.unseen)
      rmSync(first.workingFolder, { recursive: true, force: true })
      yield* client["tab.open"]({ sessionId: created.id })
      const picked = yield* client["session.pickWorkingFolder"]({
        sessionId: created.id,
        workingFolder: { kind: "new_worktree" },
      })
      return {
        sessionId: created.id,
        picked,
        status: (yield* sessionOf(client, created.id))?.status,
        items: yield* itemsOf(client, created.id),
      }
    }),
  )

  const branch = `ivin/${sessionId.slice(0, 8)}-2`
  expect(picked).toMatchObject({
    branch,
    inWorktree: true,
    workingFolderDeleted: false,
    unseen: false,
  })
  expect(existsSync(join(picked.workingFolder, "ahead.txt"))).toBe(true)
  expect(items.filter((i) => i.type === "working_folder").at(-1)).toMatchObject({
    path: picked.workingFolder,
    cause: "pick",
  })
  expect(status).toBe("idle")
})

const approvalTurn = (
  command: string,
  before: readonly ScriptedElement[] = [],
): ScriptedElement[] => [
  { type: "status", status: "running", raw: null },
  ...before,
  { type: "tool_call", toolCallId: "t1", name: "Bash", input: { command }, raw: null },
  {
    type: "approval_request",
    requestId: "r1",
    toolCallId: "t1",
    name: "Bash",
    input: { command },
    raw: null,
  },
  { type: "tool_result", toolCallId: "t1", output: "", isError: false, raw: null },
  { type: "assistant_text", text: "Done.", raw: null },
  { type: "status", status: "idle", raw: null },
]

test("a session follows its worktree when the agent moves it with paths relative to another folder", async () => {
  const path = addWorktree("old")
  const moved = join(project, ".worktrees", "new")
  const move = `cd ${project} && git worktree move .worktrees/old .worktrees/new && cd .worktrees/new`
  const { session, items } = await withServer(
    [],
    (client) =>
      Effect.gen(function* () {
        const sessionId = yield* startInWorktree(client, path)
        yield* untilStatus(client, sessionId, "idle")
        yield* client["session.sendMessage"]({ sessionId, messageId: "m2", text: "rename" })
        yield* untilStatus(client, sessionId, "waiting")
        git(project, "worktree", "move", path, moved)
        yield* client["session.answerApproval"]({ sessionId, requestId: "r1", allow: true })
        yield* untilStatus(client, sessionId, "idle")
        return {
          session: yield* sessionOf(client, sessionId),
          items: yield* itemsOf(client, sessionId),
        }
      }),
    [turn, approvalTurn(move)],
  )

  expect(session).toMatchObject({
    workingFolder: moved,
    branch: "old",
    workingFolderDeleted: false,
  })
  expect(items.filter((i) => i.type === "working_folder").at(-1)).toMatchObject({
    path: moved,
    cause: "adoption",
  })
})

test("a session takes the branch its agent checks out in its worktree, without moving", async () => {
  const path = addWorktree("first")
  const session = await withServer(
    [],
    (client) =>
      Effect.gen(function* () {
        const sessionId = yield* startInWorktree(client, path)
        yield* untilStatus(client, sessionId, "idle")
        yield* client["session.sendMessage"]({ sessionId, messageId: "m2", text: "branch" })
        yield* untilStatus(client, sessionId, "waiting")
        git(path, "checkout", "--quiet", "-b", "fix/second")
        yield* client["session.answerApproval"]({ sessionId, requestId: "r1", allow: true })
        yield* untilStatus(client, sessionId, "idle")
        return yield* sessionOf(client, sessionId)
      }),
    [turn, approvalTurn("git checkout -b fix/second")],
  )

  expect(session).toMatchObject({ workingFolder: path, inWorktree: true, branch: "fix/second" })
})

const removeDuringRun = (
  start: (client: Client) => Effect.Effect<string, unknown>,
  path: string,
  scripted: readonly (readonly ScriptedElement[])[],
) =>
  withServer(
    [],
    (client) =>
      Effect.gen(function* () {
        const sessionId = yield* start(client)
        yield* untilStatus(client, sessionId, "idle")
        yield* client["session.sendMessage"]({ sessionId, messageId: "m2", text: "check" })
        yield* untilStatus(client, sessionId, "waiting")
        git(project, "worktree", "remove", "--force", path)
        yield* client["session.answerApproval"]({ sessionId, requestId: "r1", allow: true })
        yield* untilStatus(client, sessionId, "idle")
        yield* client["tab.open"]({ sessionId })
        return {
          session: yield* sessionOf(client, sessionId),
          items: yield* itemsOf(client, sessionId),
        }
      }),
    scripted,
  )

test("removing a worktree the agent adopted during the run returns the session to the folder it left", async () => {
  const path = addWorktree("shot")
  const { session, items } = await removeDuringRun(
    (client) =>
      client["project.open"]({ path: project }).pipe(
        Effect.andThen(client["session.create"]({ projectPath: project })),
        Effect.tap((created) => send(client, created.id, "m1")),
        Effect.map((created) => created.id),
      ),
    path,
    [
      turn,
      approvalTurn("git worktree remove --force .worktrees/shot", [
        {
          type: "tool_call",
          toolCallId: "t0",
          name: "Bash",
          input: { command: "cd .worktrees/shot" },
          raw: null,
        },
        { type: "tool_result", toolCallId: "t0", output: "", isError: false, raw: null },
      ]),
    ],
  )

  expect(session).toMatchObject({
    workingFolder: project,
    inWorktree: false,
    branch: "main",
    workingFolderDeleted: false,
  })
  expect(items.filter((i) => i.type === "working_folder")).toMatchObject([
    { path, cause: "adoption" },
    { path: project, cause: "adoption" },
  ])
})

test("removing the worktree the session started the run in leaves it marked as deleted", async () => {
  const path = addWorktree("own")
  const { session } = await removeDuringRun((client) => startInWorktree(client, path), path, [
    turn,
    approvalTurn(`cd ${project} && git worktree remove --force .worktrees/own`),
  ])

  expect(session).toMatchObject({ workingFolder: path, workingFolderDeleted: true })
})

test("picking a working folder while the agent works is refused, and the run goes on", async () => {
  const path = addWorktree("gone")
  const closed: string[] = []
  const { error, closedDuringTurn, session, items } = await withServer(
    [],
    (client) =>
      Effect.gen(function* () {
        const sessionId = yield* startInWorktree(client, path)
        yield* untilStatus(client, sessionId, "idle")
        yield* client["session.sendMessage"]({ sessionId, messageId: "m2", text: "go" })
        yield* untilStatus(client, sessionId, "waiting")
        const error = yield* Effect.flip(
          client["session.pickWorkingFolder"]({ sessionId, workingFolder: { kind: "checkout" } }),
        )
        const closedDuringTurn = [...closed]
        yield* client["session.answerApproval"]({ sessionId, requestId: "r1", allow: true })
        yield* untilStatus(client, sessionId, "idle")
        return {
          error,
          closedDuringTurn,
          session: yield* sessionOf(client, sessionId),
          items: yield* itemsOf(client, sessionId),
        }
      }),
    [turn, approvalTurn("ls")],
    closed,
  )

  expect(error).toMatchObject({ _tag: "SessionWorking" })
  expect(closedDuringTurn).toEqual([])
  expect(session).toMatchObject({ workingFolder: path })
  expect(items.at(-1)).toMatchObject({ type: "message", role: "assistant" })
})

test("an edit-mode run from the checkout stops when the agent follows into a worktree", async () => {
  const path = addWorktree("follow")
  const app = join(project, ".ivin", "apps", "demo")
  writeIn(app, "app.json", JSON.stringify({ name: "Demo", start: "node a.js", edit: "vite" }))
  const spawned: string[] = []
  const killed: string[] = []
  const launcher = Layer.succeed(MiniAppLauncher)({
    spawn: (command) =>
      Effect.sync(() => {
        spawned.push(command)
        return { kill: Effect.sync(() => void killed.push(command)) }
      }),
    freePort: () => Effect.succeed(41_000),
    portAccepts: () => Effect.succeed(false),
    install: () => Effect.succeed({ done: Effect.succeed(true), kill: Effect.void }),
  })

  const result = await withTestServer(
    (client) =>
      Effect.gen(function* () {
        yield* client["project.open"]({ path: project })
        const created = yield* client["session.create"]({ projectPath: project })
        yield* sendFirst(client, created.id, { kind: "checkout" })
        yield* untilStatus(client, created.id, "idle")
        yield* client["miniApp.startEdit"]({ appId: app, sessionId: created.id })
        // A stop before the spawn kills no process.
        yield* until(Effect.succeed(spawned), (list) => list.length > 0)
        yield* client["session.sendMessage"]({
          sessionId: created.id,
          messageId: "m2",
          text: "move",
        })
        yield* untilStatus(client, created.id, "waiting")
        yield* client["session.answerApproval"]({
          sessionId: created.id,
          requestId: "r1",
          allow: true,
        })
        yield* untilStatus(client, created.id, "idle")
        return {
          session: yield* sessionOf(client, created.id),
          killed: yield* until(Effect.succeed(killed), (list) => list.length > 0),
        }
      }),
    {
      turns: [turn, approvalTurn("cd .worktrees/follow", [])],
      scripted: { starts: [], closed: [], reportSession: true },
      services: layerServices.pipe(
        Layer.provideMerge(Layer.mergeAll(launcher, layerFsMiniAppFiles(join(root, "home")))),
      ),
    },
  )

  expect(result.session).toMatchObject({ workingFolder: path })
  expect(result.killed).toEqual(["vite"])
})
