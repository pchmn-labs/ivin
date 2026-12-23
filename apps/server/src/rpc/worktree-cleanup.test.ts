import { ProjectRpcs } from "@ivin/contracts/project"
import {
  type ChildWorkingFolder,
  SessionRpcs,
  type WorkingFolderChoice,
} from "@ivin/contracts/session"
import { SettingRpcs } from "@ivin/contracts/setting"
import { TabRpcs } from "@ivin/contracts/tab"
import type { HarnessOutput } from "@ivin/contracts/transcript"
import { Effect, Fiber, Layer, Stream } from "effect"
import { existsSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import type { DatabaseSync } from "node:sqlite"
import { expect, test, vi } from "vitest"
import { SessionRuns } from "../modules/session/usecases/session-runs.ts"
import { WorktreeCleanup } from "../modules/session/usecases/worktree-cleanup.ts"
import { commit, git, mergeOnOrigin, useClonedProjectTemplate } from "./git-fixture.ts"
import { projectHandlers } from "./handlers/project.ts"
import { sessionHandlers } from "./handlers/session.ts"
import { settingHandlers } from "./handlers/setting.ts"
import { layerTabServices, tabHandlers } from "./handlers/tab.ts"
import { type ClientOf, newDatabase, testServerFor } from "./test-server.ts"

const WorktreeCleanupRpcs = ProjectRpcs.merge(SessionRpcs, SettingRpcs, TabRpcs)
type Client = ClientOf<typeof WorktreeCleanupRpcs>
const { withServer: withTestServer } = testServerFor(
  WorktreeCleanupRpcs,
  Layer.mergeAll(projectHandlers, sessionHandlers, settingHandlers, tabHandlers),
  layerTabServices,
)

// Each test runs up to forty git commands, 0.6 s alone but 10x slower while the whole suite runs.
vi.setConfig({ testTimeout: 10_000 })

const turn: readonly HarnessOutput[] = [
  { type: "status", status: "running", raw: null },
  { type: "assistant_text", text: "Done.", raw: null },
  { type: "status", status: "idle", raw: null },
]
const working: readonly HarnessOutput[] = [{ type: "status", status: "running", raw: null }]

const clone = useClonedProjectTemplate(({ project }) => {
  writeFileSync(join(project, ".git", "info", "exclude"), ".worktrees/\n")
})

const withServer = <A, E>(
  use: (client: Client) => Effect.Effect<A, E, WorktreeCleanup | SessionRuns>,
  {
    settings = [],
    turns = [turn],
    db,
  }: { settings?: string[]; turns?: (typeof turn)[]; db?: DatabaseSync } = {},
) => withTestServer(use, { settings, turns, ...(db && { db }) })

// A session with an open tab, started in `workingFolder`.
const startSession = (project: string, client: Client, workingFolder: WorkingFolderChoice) =>
  Effect.gen(function* () {
    const created = yield* client["session.create"]({ projectPath: project })
    yield* client["tab.open"]({ sessionId: created.id })
    return yield* client["session.sendMessage"]({
      sessionId: created.id,
      messageId: crypto.randomUUID(),
      text: "go",
      workingFolder,
    })
  })

const closeTab = (project: string, client: Client, sessionId: string) =>
  Effect.gen(function* () {
    yield* client["tab.close"]({ sessionId })
    yield* (yield* WorktreeCleanup).settled
    const sessions = yield* client["session.list"]({ projectPath: project })
    return sessions.find((session) => session.id === sessionId)!
  })

// Closes the tab of a worktree session once `prepare` has run in its worktree.
const closeWorktreeSession = (
  project: string,
  prepare: (worktree: string, branch: string) => void,
  options?: Parameters<typeof withServer>[1],
) =>
  withServer(
    (client) =>
      Effect.gen(function* () {
        yield* client["project.open"]({ path: project })
        if (options?.settings) yield* settingsRead(client)
        const session = yield* startSession(project, client, { kind: "new_worktree" })
        prepare(session.workingFolder, session.branch!)
        return {
          worktree: session.workingFolder,
          closed: yield* closeTab(project, client, session.id),
        }
      }),
    options,
  )

const settingsRead = (client: Client) =>
  client["setting.watch"]().pipe(
    Stream.filter(({ settings }) => !settings.worktrees.removeOnTabClose),
    Stream.runHead,
  )

const commitAndPush = (worktree: string, branch: string, file = "work.txt") => {
  commit(worktree, file)
  git(worktree, "push", "--quiet", "origin", branch)
}

test("a worktree whose branch was merged is removed when its tab closes, and its session marked", async () => {
  const { project, upstream } = clone()
  const { worktree, closed } = await closeWorktreeSession(project, (worktree, branch) => {
    commitAndPush(worktree, branch)
    mergeOnOrigin(upstream, branch, "merge")
  })

  expect(existsSync(worktree)).toBe(false)
  expect(git(project, "worktree", "list")).not.toContain(worktree)
  expect(git(project, "branch", "--format=%(refname:short)")).toBe("main")
  expect(closed.workingFolderDeleted).toBe(true)
})

test("a worktree whose branch was squash merged is removed, even after main edited its lines", async () => {
  const { project, upstream } = clone()
  const { worktree } = await closeWorktreeSession(project, (worktree, branch) => {
    commitAndPush(worktree, branch)
    mergeOnOrigin(upstream, branch, "squash")
    commit(upstream, "work.txt", "edited on main")
    git(upstream, "push", "--quiet", "origin", "main")
  })

  expect(existsSync(worktree)).toBe(false)
  expect(git(project, "branch", "--format=%(refname:short)")).toBe("main")
})

test("a removed worktree on the default branch leaves that branch", async () => {
  const { project } = clone()
  git(project, "checkout", "--quiet", "-b", "elsewhere")
  const onMain = join(project, ".worktrees", "on-main")
  git(project, "worktree", "add", "--quiet", onMain, "main")

  await withServer((client) =>
    Effect.gen(function* () {
      yield* client["project.open"]({ path: project })
      const session = yield* startSession(project, client, {
        kind: "existing_worktree",
        path: onMain,
      })
      yield* closeTab(project, client, session.id)
    }),
  )

  expect(existsSync(onMain)).toBe(false)
  expect(git(project, "branch", "--format=%(refname:short)").split("\n")).toContain("main")
})

test("a merged worktree with local changes is kept", async () => {
  const { project, upstream } = clone()
  const { worktree, closed } = await closeWorktreeSession(project, (worktree, branch) => {
    commitAndPush(worktree, branch)
    mergeOnOrigin(upstream, branch, "merge")
    writeFileSync(join(worktree, "draft.txt"), "untracked")
  })

  expect(existsSync(join(worktree, "draft.txt"))).toBe(true)
  expect(closed.workingFolderDeleted).toBe(false)
})

test("a worktree whose branch is pushed but not merged is kept", async () => {
  const { project } = clone()
  const { worktree } = await closeWorktreeSession(project, commitAndPush)

  expect(existsSync(worktree)).toBe(true)
})

test("a worktree with an unpushed commit is kept", async () => {
  const { project } = clone()
  const { worktree } = await closeWorktreeSession(project, (worktree) =>
    commit(worktree, "work.txt"),
  )

  expect(existsSync(worktree)).toBe(true)
})

test("a worktree with no commit of its own is kept when settings.json turns removal off", async () => {
  const { project } = clone()
  const { worktree } = await closeWorktreeSession(project, () => {}, {
    settings: [`{ "worktrees": { "removeOnTabClose": false } }`],
  })

  expect(existsSync(worktree)).toBe(true)
})

test("a merged worktree is kept while another session with an open tab uses it", async () => {
  const { project, upstream } = clone()
  const { worktree, closed } = await withServer(
    (client) =>
      Effect.gen(function* () {
        yield* client["project.open"]({ path: project })
        const first = yield* startSession(project, client, { kind: "new_worktree" })
        yield* startSession(project, client, {
          kind: "existing_worktree",
          path: first.workingFolder,
        })
        commitAndPush(first.workingFolder, first.branch!)
        mergeOnOrigin(upstream, first.branch!, "merge")
        return {
          worktree: first.workingFolder,
          closed: yield* closeTab(project, client, first.id),
        }
      }),
    { turns: [turn] },
  )

  expect(existsSync(worktree)).toBe(true)
  expect(closed.workingFolderDeleted).toBe(false)
})

test("a merged worktree is kept while its agent still runs with its tab closed", async () => {
  const { project, upstream } = clone()
  const { worktree } = await withServer(
    (client) =>
      Effect.gen(function* () {
        yield* client["project.open"]({ path: project })
        yield* client["setting.watch"]().pipe(
          Stream.filter(({ settings }) => !settings.tabs.stopAgentOnClose),
          Stream.runHead,
        )
        const session = yield* startSession(project, client, { kind: "new_worktree" })
        commitAndPush(session.workingFolder, session.branch!)
        mergeOnOrigin(upstream, session.branch!, "merge")
        yield* closeTab(project, client, session.id)
        return { worktree: session.workingFolder }
      }),
    { settings: [`{ "tabs": { "stopAgentOnClose": false } }`], turns: [working] },
  )

  expect(existsSync(worktree)).toBe(true)
})

test("closing a tab sweeps the merged worktrees agents made under .worktrees/, and keeps the others", async () => {
  const { project, upstream } = clone()
  const agentWorktree = (name: string) => {
    const path = join(project, ".worktrees", name)
    git(project, "worktree", "add", "--quiet", "-b", name, path, "origin/main")
    commitAndPush(path, name, `${name}.txt`)
    return path
  }
  const merged = agentWorktree("merged")
  const unmerged = agentWorktree("unmerged")
  mergeOnOrigin(upstream, "merged", "merge")
  const empty = join(project, ".worktrees", "empty")
  git(project, "worktree", "add", "--quiet", "-b", "empty", empty, "origin/main")

  const { closed } = await withServer((client) =>
    Effect.gen(function* () {
      yield* client["project.open"]({ path: project })
      const session = yield* startSession(project, client, { kind: "checkout" })
      return { closed: yield* closeTab(project, client, session.id) }
    }),
  )

  expect(existsSync(merged)).toBe(false)
  expect(existsSync(unmerged)).toBe(true)
  expect(existsSync(empty)).toBe(true)
  expect(existsSync(project)).toBe(true)
  expect(closed.workingFolderDeleted).toBe(false)
})

// A session whose first message made a worktree, and that never had a tab.
const startSessionWithoutTab = (project: string, client: Client) =>
  Effect.gen(function* () {
    const created = yield* client["session.create"]({ projectPath: project })
    return yield* client["session.sendMessage"]({
      sessionId: created.id,
      messageId: crypto.randomUUID(),
      text: "go",
      workingFolder: { kind: "new_worktree" },
    })
  })

const checkAllProjects = Effect.flatMap(WorktreeCleanup, (cleanup) => cleanup.checkAllProjects(0))

test("a child's worktree started from its parent's unmerged commit goes when its tab closes, unless it has a commit of its own, and the parent's stays", async () => {
  const { project } = clone()
  const outcome = await withServer((client) =>
    Effect.gen(function* () {
      yield* client["project.open"]({ path: project })
      const parent = yield* startSession(project, client, { kind: "new_worktree" })
      commit(parent.workingFolder, "parent.txt")
      const child = (workingFolder?: ChildWorkingFolder) =>
        client["session.createChild"]({
          parentSessionId: parent.id,
          text: "go",
          ...(workingFolder && { workingFolder }),
        })
      const untouched = yield* child({ kind: "new_worktree", from: "parent_commit" })
      const committed = yield* child({ kind: "new_worktree", from: "parent_commit" })
      commit(committed.workingFolder, "child.txt")
      const sharing = yield* child()
      // The parent's stored branch does not follow what a child checks out in their folder.
      git(parent.workingFolder, "checkout", "--quiet", "-b", "review")
      for (const { id } of [untouched, committed, sharing, parent])
        yield* closeTab(project, client, id)
      const exists = (session: typeof parent) => existsSync(session.workingFolder)
      return {
        untouched: exists(untouched),
        committed: exists(committed),
        shared: sharing.workingFolder === parent.workingFolder,
        parent: exists(parent),
      }
    }),
  )

  expect(outcome).toEqual({ untouched: false, committed: true, shared: true, parent: true })
})

test("the background check removes a squash-merged worktree whose tab closed before the merge", async () => {
  const { project, upstream } = clone()
  const worktree = await withServer((client) =>
    Effect.gen(function* () {
      yield* client["project.open"]({ path: project })
      const session = yield* startSession(project, client, { kind: "new_worktree" })
      commitAndPush(session.workingFolder, session.branch!)
      yield* closeTab(project, client, session.id)
      if (!existsSync(session.workingFolder)) throw new Error("removed before its merge")
      mergeOnOrigin(upstream, session.branch!, "squash")
      yield* checkAllProjects
      return session.workingFolder
    }),
  )

  expect(existsSync(worktree)).toBe(false)
})

test("after a restart, the background check removes a session's worktree with no commit and no tab", async () => {
  const { project } = clone()
  const db = newDatabase()
  const { withoutTab, withTab } = await withServer(
    (client) =>
      Effect.gen(function* () {
        yield* client["project.open"]({ path: project })
        const withoutTab = yield* startSessionWithoutTab(project, client)
        const withTab = yield* startSession(project, client, { kind: "new_worktree" })
        return { withoutTab: withoutTab.workingFolder, withTab: withTab.workingFolder }
      }),
    { turns: [turn, turn], db },
  )
  // The agents stopped with the first server; the second has none running.
  await withServer(() => checkAllProjects, { db })

  expect(existsSync(withoutTab)).toBe(false)
  expect(existsSync(withTab)).toBe(true)
})

test("the background check keeps a session's worktree with no commit while a message to it is being sent", async () => {
  const { project } = clone()
  const db = newDatabase()
  const session = await withServer(
    (client) =>
      Effect.gen(function* () {
        yield* client["project.open"]({ path: project })
        return yield* startSessionWithoutTab(project, client)
      }),
    { db },
  )
  const kept = await withServer(
    () =>
      Effect.gen(function* () {
        const runs = yield* SessionRuns
        yield* runs.starting(session.id, checkAllProjects)
        return existsSync(session.workingFolder)
      }),
    { db },
  )

  expect(kept).toBe(true)
})

test("the background check keeps a worktree with no commit that no session works in", async () => {
  const { project } = clone()
  const empty = join(project, ".worktrees", "empty")
  git(project, "worktree", "add", "--quiet", "-b", "empty", empty, "origin/main")

  await withServer((client) =>
    Effect.gen(function* () {
      yield* client["project.open"]({ path: project })
      yield* checkAllProjects
    }),
  )

  expect(existsSync(empty)).toBe(true)
})

test("the background check does nothing when settings.json turns removal off", async () => {
  const { project } = clone()
  const worktree = await withServer(
    (client) =>
      Effect.gen(function* () {
        yield* client["project.open"]({ path: project })
        yield* settingsRead(client)
        const session = yield* startSessionWithoutTab(project, client)
        yield* checkAllProjects
        return session.workingFolder
      }),
    { settings: [`{ "worktrees": { "removeOnTabClose": false } }`] },
  )

  expect(existsSync(worktree)).toBe(true)
})

test("the background check runs again at each interval", async () => {
  const { project, upstream } = clone()
  // Each pass fetches origin: give the polling room under a loaded suite.
  const goneWithin = (path: string) =>
    Effect.gen(function* () {
      for (let i = 0; i < 200 && existsSync(path); i++) yield* Effect.sleep("25 millis")
      return !existsSync(path)
    })
  const agentWorktree = (name: string) => {
    const path = join(project, ".worktrees", name)
    git(project, "worktree", "add", "--quiet", "-b", name, path, "origin/main")
    commitAndPush(path, name, `${name}.txt`)
    return path
  }
  const first = agentWorktree("one")
  const second = agentWorktree("two")
  mergeOnOrigin(upstream, "one", "merge")

  const gone = await withServer((client) =>
    Effect.gen(function* () {
      yield* client["project.open"]({ path: project })
      const cleanup = yield* WorktreeCleanup
      const fiber = yield* Effect.forkChild(
        cleanup.checkRegularly({ firstAfter: "0 millis", every: "20 millis" }),
      )
      const firstGone = yield* goneWithin(first)
      const secondKept = existsSync(second)
      mergeOnOrigin(upstream, "two", "merge")
      const secondGone = yield* goneWithin(second)
      yield* Fiber.interrupt(fiber)
      return { firstGone, secondKept, secondGone }
    }),
  )

  expect(gone).toEqual({ firstGone: true, secondKept: true, secondGone: true })
})
