import { AnnotationRpcs } from "@ivin/contracts/annotation"
import { ProjectRpcs } from "@ivin/contracts/project"
import { SessionRpcs, type WorkingFolderChoice } from "@ivin/contracts/session"
import { TabRpcs } from "@ivin/contracts/tab"
import type { HarnessOutput } from "@ivin/contracts/transcript"
import { WorktreeRpcs, type WorktreeState } from "@ivin/contracts/worktree"
import { Effect, Layer, Stream } from "effect"
import { chmodSync, existsSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { expect, test, vi } from "vitest"
import { WorktreeCleanup } from "../modules/session/usecases/worktree-cleanup.ts"
import { commit, git, mergeOnOrigin, useClonedProjectTemplate } from "./git-fixture.ts"
import { annotationHandlers } from "./handlers/annotation.ts"
import { projectHandlers } from "./handlers/project.ts"
import { sessionHandlers } from "./handlers/session.ts"
import { layerTabServices, tabHandlers } from "./handlers/tab.ts"
import { worktreeHandlers } from "./handlers/worktree.ts"
import { type ClientOf, testServerFor } from "./test-server.ts"

const Rpcs = ProjectRpcs.merge(SessionRpcs, TabRpcs, AnnotationRpcs, WorktreeRpcs)
type Client = ClientOf<typeof Rpcs>
const { withServer: withTestServer } = testServerFor(
  Rpcs,
  Layer.mergeAll(
    projectHandlers,
    sessionHandlers,
    tabHandlers,
    annotationHandlers,
    worktreeHandlers,
  ),
  layerTabServices,
)

// Real git, up to a hundred commands per test.
vi.setConfig({ testTimeout: 20_000 })

const turn: readonly HarnessOutput[] = [{ type: "status", status: "idle", raw: null }]

const clone = useClonedProjectTemplate(({ project }) => {
  writeFileSync(join(project, ".git", "info", "exclude"), ".worktrees/\n")
})

const withServer = <A, E>(
  project: string,
  use: (client: Client) => Effect.Effect<A, E, WorktreeCleanup>,
) =>
  withTestServer(
    (client) => client["project.open"]({ path: project }).pipe(Effect.andThen(use(client))),
    { turns: [turn, turn] },
  )

const addWorktree = (
  project: string,
  branch: string,
  path = join(project, ".worktrees", branch),
) => {
  git(project, "worktree", "add", "--quiet", "-b", branch, path, "origin/main")
  return path
}

const startSession = (client: Client, project: string, workingFolder: WorkingFolderChoice) =>
  Effect.gen(function* () {
    const { id } = yield* client["session.create"]({ projectPath: project })
    return yield* client["session.sendMessage"]({
      sessionId: id,
      messageId: crypto.randomUUID(),
      text: "go",
      workingFolder,
    })
  })

const listings = (client: Client, project: string) =>
  client["worktree.listStates"]({ projectPath: project }).pipe(Stream.runCollect)

const isRead = (worktree: { readonly path: string }): worktree is WorktreeState =>
  !("unread" in worktree)

const readStates = (client: Client, project: string) =>
  listings(client, project).pipe(
    Effect.map(
      (all) =>
        new Map(
          all
            .at(-1)!
            .worktrees.filter(isRead)
            .map((w) => [w.path, w]),
        ),
    ),
  )

const remove = (client: Client, project: string, worktrees: readonly WorktreeState[]) =>
  client["worktree.delete"]({
    projectPath: project,
    worktrees,
  }).pipe(Stream.runCollect)

const branches = (project: string) =>
  git(project, "branch", "--format=%(refname:short)").split("\n")

test("each worktree is read with what decides whether it can go", async () => {
  const { root, project, upstream } = clone()
  const merged = addWorktree(project, "merged", join(root, "outside"))
  commit(merged, "merged.txt")
  git(merged, "push", "--quiet", "origin", "merged")
  const dirty = addWorktree(project, "dirty")
  writeFileSync(join(dirty, "a.txt"), "a")
  writeFileSync(join(dirty, "first.txt"), "changed")
  const unmerged = addWorktree(project, "unmerged")
  commit(unmerged, "pushed.txt")
  git(unmerged, "push", "--quiet", "origin", "unmerged")
  commit(unmerged, "local.txt")
  const detached = join(project, ".worktrees", "detached")
  git(project, "worktree", "add", "--quiet", "--detach", detached, "origin/main")
  const empty = addWorktree(project, "empty")
  const used = addWorktree(project, "used")
  mergeOnOrigin(upstream, "merged", "squash")
  git(upstream, "push", "--quiet", "origin", ":merged")

  const { first, last, idle } = await withServer(project, (client) =>
    Effect.gen(function* () {
      const session = yield* startSession(client, project, {
        kind: "existing_worktree",
        path: used,
      })
      yield* client["tab.open"]({ sessionId: session.id })
      yield* client["annotation.add"]({
        target: { _tag: "session", sessionId: session.id },
        ns: "github",
        kind: "pr",
        data: { url: "https://github.com/o/r/pull/7", relation: "created", state: "open" },
      })
      const all = yield* listings(client, project)
      yield* client["tab.close"]({ sessionId: session.id })
      yield* (yield* WorktreeCleanup).settled
      return { first: all[0]!, last: all.at(-1)!, idle: all.length }
    }),
  )

  const of = (listing: typeof last, path: string) => listing.worktrees.find((w) => w.path === path)
  expect(idle).toBe(2)
  expect([first.fetch, last.fetch]).toEqual(["fetching", "done"])
  // Merged on origin since the last fetch.
  expect(of(first, merged)).toMatchObject({ canGo: false, loss: { commits: 0 } })
  expect(of(last, merged)).toMatchObject({
    canGo: true,
    merged: true,
    base: "origin/main",
    loss: { uncommittedFiles: 0, commits: 0 },
  })
  expect(of(last, dirty)).toMatchObject({
    canGo: false,
    loss: { uncommittedFiles: 2, commits: 0 },
  })
  expect(of(last, unmerged)).toMatchObject({
    canGo: false,
    commitsNotInBase: 2,
    loss: { uncommittedFiles: 0, commits: 1 },
  })
  expect(of(last, detached)).toMatchObject({ canGo: false, detached: true, branch: null })
  expect(of(last, empty)).toMatchObject({ canGo: false, merged: true, hasCommits: false })
  expect(of(last, used)).toMatchObject({
    canGo: false,
    use: "tab",
    sessions: [{ tabOpen: true }],
    pullRequests: [{ url: "https://github.com/o/r/pull/7", state: "open" }],
  })
})

test("a worktree with no commit can go once a session worked in it, and none can without origin", async () => {
  const { project } = clone()
  const path = addWorktree(project, "empty")
  const { before, without } = await withServer(project, (client) =>
    Effect.gen(function* () {
      const session = yield* startSession(client, project, { kind: "existing_worktree", path })
      // Its agent stops with its tab.
      yield* client["tab.open"]({ sessionId: session.id })
      const file = join(path, "keep.txt")
      writeFileSync(file, "keeps the worktree from the cleanup")
      yield* client["tab.close"]({ sessionId: session.id })
      yield* (yield* WorktreeCleanup).settled
      rmSync(file)
      const before = yield* readStates(client, project)
      git(project, "remote", "remove", "origin")
      return { before, without: yield* readStates(client, project) }
    }),
  )

  expect(before.get(path)).toMatchObject({ canGo: true, use: null, hasCommits: false })
  expect(without.get(path)).toMatchObject({
    canGo: false,
    base: null,
    commitsNotInBase: null,
    loss: { commits: 0 },
  })
})

test("deleting a worktree with changes deletes its local branch and keeps the remote one", async () => {
  const { project } = clone()
  const path = addWorktree(project, "feat")
  commit(path, "pushed.txt")
  git(path, "push", "--quiet", "origin", "feat")
  writeFileSync(join(path, "draft.txt"), "draft")

  const answers = await withServer(project, (client) =>
    Effect.gen(function* () {
      const states = yield* readStates(client, project)
      return yield* remove(client, project, [states.get(path)!])
    }),
  )

  expect(answers).toEqual([{ _tag: "deleted", path, branchesKept: [], folderLeft: false }])
  expect(existsSync(path)).toBe(false)
  expect(git(project, "worktree", "list")).not.toContain(path)
  expect(branches(project)).toEqual(["main"])
  expect(git(project, "ls-remote", "origin", "refs/heads/feat")).not.toBe("")
})

test("a file added since the list was read keeps its worktree, and a locked one stays; the others go", async () => {
  const { project } = clone()
  const changed = addWorktree(project, "changed")
  const locked = addWorktree(project, "locked")
  const gone = addWorktree(project, "gone")
  git(project, "worktree", "lock", "--reason", "on a USB disk", locked)

  const { answers, retried } = await withServer(project, (client) =>
    Effect.gen(function* () {
      const states = yield* readStates(client, project)
      writeFileSync(join(changed, "late.txt"), "late")
      const answers = yield* remove(client, project, [...states.values()])
      const now = answers.flatMap((answer) =>
        answer._tag === "kept" && answer.path === changed ? [answer.worktree!] : [],
      )
      return { answers, retried: yield* remove(client, project, now) }
    }),
  )

  const of = (path: string) => answers.find((answer) => answer.path === path)
  expect(of(changed)).toMatchObject({
    _tag: "kept",
    reason: { _tag: "losesMore" },
    worktree: { loss: { uncommittedFiles: 1 } },
  })
  expect(of(locked)).toMatchObject({
    _tag: "kept",
    reason: { _tag: "locked", lockReason: "on a USB disk" },
  })
  expect(of(gone)).toMatchObject({ _tag: "deleted" })
  expect(retried).toMatchObject([{ _tag: "deleted", path: changed }])
  expect(branches(project)).toEqual(["locked", "main"])
})

test("a worktree whose session's tab opened since is kept, and one on the default branch keeps the branch", async () => {
  const { project } = clone()
  git(project, "checkout", "--quiet", "-b", "elsewhere")
  const onMain = join(project, ".worktrees", "on-main")
  git(project, "worktree", "add", "--quiet", onMain, "main")
  commit(onMain, "local.txt")
  const used = addWorktree(project, "used")

  const { state, answers } = await withServer(project, (client) =>
    Effect.gen(function* () {
      const states = yield* readStates(client, project)
      const session = yield* startSession(client, project, {
        kind: "existing_worktree",
        path: used,
      })
      yield* client["tab.open"]({ sessionId: session.id })
      return {
        state: states.get(onMain),
        answers: yield* remove(client, project, [...states.values()]),
      }
    }),
  )

  // The branch stays, so its commit is not lost.
  expect(state).toMatchObject({ loss: { commits: 0 }, commitsNotInBase: 1 })
  expect(answers).toHaveLength(2)
  expect(answers).toContainEqual({
    _tag: "deleted",
    path: onMain,
    branchesKept: [],
    folderLeft: false,
  })
  expect(answers).toContainEqual(
    expect.objectContaining({ _tag: "kept", path: used, reason: { _tag: "inUse", use: "tab" } }),
  )
  expect(branches(project)).toEqual(["elsewhere", "main", "used"])
})

test("deleting a worktree marks its session, and a worktree inside another goes before it", async () => {
  const { project } = clone()
  const outer = addWorktree(project, "outer")
  const inner = addWorktree(project, "inner", join(outer, ".worktrees", "inner"))

  const { alone, both, sessions } = await withServer(project, (client) =>
    Effect.gen(function* () {
      const session = yield* startSession(client, project, {
        kind: "existing_worktree",
        path: inner,
      })
      writeFileSync(join(inner, "draft.txt"), "draft")
      yield* client["tab.open"]({ sessionId: session.id })
      yield* client["tab.close"]({ sessionId: session.id })
      yield* (yield* WorktreeCleanup).settled
      const states = yield* readStates(client, project)
      return {
        alone: yield* remove(client, project, [states.get(outer)!]),
        both: yield* remove(client, project, [states.get(outer)!, states.get(inner)!]),
        sessions: yield* client["session.list"]({ projectPath: project }),
      }
    }),
  )

  expect(alone).toMatchObject([{ _tag: "kept", reason: { _tag: "holdsWorktree" } }])
  expect(both.map((answer) => [answer._tag, answer.path])).toEqual([
    ["deleted", inner],
    ["deleted", outer],
  ])
  expect(sessions).toMatchObject([{ workingFolderDeleted: true }])
})

test("a worktree with submodules never goes, and one whose changes were replaced is kept", async () => {
  const { root, project } = clone()
  const withSubmodule = addWorktree(project, "with-submodule")
  git(
    withSubmodule,
    "-c",
    "protocol.file.allow=always",
    "submodule",
    "add",
    "--quiet",
    join(root, "origin.git"),
    "lib",
  )
  git(withSubmodule, "commit", "--quiet", "-m", "lib")
  const edited = addWorktree(project, "edited")
  writeFileSync(join(edited, "first-draft.txt"), "a")

  const { state, answers } = await withServer(project, (client) =>
    Effect.gen(function* () {
      const states = yield* readStates(client, project)
      rmSync(join(edited, "first-draft.txt"))
      writeFileSync(join(edited, "second-draft.txt"), "b")
      const answers = yield* remove(client, project, [...states.values()])
      return { state: states.get(withSubmodule), answers }
    }),
  )

  expect(state).toMatchObject({ canGo: false, holdsSubmodules: true })
  const reasonOf = (path: string) => answers.find((answer) => answer.path === path)
  expect(reasonOf(withSubmodule)).toMatchObject({ reason: { _tag: "holdsSubmodules" } })
  expect(reasonOf(edited)).toMatchObject({ reason: { _tag: "changed" } })
  expect(existsSync(join(edited, "second-draft.txt"))).toBe(true)
})

test("a worktree git deletes only partly loses its branch, and the answer says its folder is left", async () => {
  const { project } = clone()
  const path = addWorktree(project, "stuck")
  const folder = join(path, "folder")
  mkdirSync(folder)
  commit(path, "folder/file.txt")
  chmodSync(folder, 0o555)
  try {
    const answers = await withServer(project, (client) =>
      Effect.gen(function* () {
        const states = yield* readStates(client, project)
        return yield* remove(client, project, [states.get(path)!])
      }),
    )
    expect(answers).toEqual([{ _tag: "deleted", path, branchesKept: [], folderLeft: true }])
    expect(branches(project)).toEqual(["main"])
  } finally {
    chmodSync(folder, 0o755)
  }
})

test("a session of a project opened through a link keeps the worktree, which that project does not list", async () => {
  const { root, project } = clone()
  const path = addWorktree(project, "linked")
  mkdirSync(join(path, "app"))
  const link = join(root, "link")
  symlinkSync(join(path, "app"), link)

  const { fromProject, fromLink } = await withServer(project, (client) =>
    Effect.gen(function* () {
      yield* client["project.open"]({ path: link })
      const session = yield* startSession(client, link, { kind: "checkout" })
      yield* client["tab.open"]({ sessionId: session.id })
      return {
        fromProject: yield* readStates(client, project),
        fromLink: yield* readStates(client, link),
      }
    }),
  )

  expect(fromProject.get(path)).toMatchObject({ use: "tab", canGo: false })
  expect([...fromLink.keys()]).toEqual([])
})

test("a pull request two sessions link shows the state the latest link says", async () => {
  const { project } = clone()
  const path = addWorktree(project, "shared")
  const states = await withServer(project, (client) =>
    Effect.gen(function* () {
      const link = (sessionId: string, state: "open" | "merged") =>
        client["annotation.add"]({
          target: { _tag: "session", sessionId },
          ns: "github",
          kind: "pr",
          data: { url: "https://github.com/o/r/pull/7", relation: "created", state },
        })
      const older = yield* startSession(client, project, { kind: "existing_worktree", path })
      yield* link(older.id, "open")
      const newer = yield* startSession(client, project, { kind: "existing_worktree", path })
      yield* client["tab.open"]({ sessionId: newer.id })
      yield* link(newer.id, "merged")
      return yield* readStates(client, project)
    }),
  )
  expect(states.get(path)?.pullRequests).toMatchObject([{ state: "merged" }])
})
