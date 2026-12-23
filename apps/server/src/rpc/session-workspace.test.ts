import { FileRpcs } from "@ivin/contracts/file"
import { ProjectRpcs } from "@ivin/contracts/project"
import { SessionRpcs, type WorkingFolderChoice } from "@ivin/contracts/session"
import { TabRpcs } from "@ivin/contracts/tab"
import { TranscriptRpcs } from "@ivin/contracts/transcript"
import { WorktreeRpcs, type WorktreeState } from "@ivin/contracts/worktree"
import type { StartInput } from "@ivin/harness"
import { Effect, Layer, Option, Stream } from "effect"
import {
  appendFileSync,
  chmodSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  utimesSync,
  writeFileSync,
} from "node:fs"
import { join } from "node:path"
import { expect, test, vi } from "vitest"
import { WorktreeCleanup } from "../modules/session/usecases/worktree-cleanup.ts"
import { commit, git, useFolderTemplate } from "./git-fixture.ts"
import { fileHandlers, layerFileOnlyServices } from "./handlers/file.ts"
import { projectHandlers, layerProjectServices } from "./handlers/project.ts"
import { layerSessionAdapters, sessionHandlers } from "./handlers/session.ts"
import { layerSettingServices } from "./handlers/setting.ts"
import { layerTabCore, tabHandlers } from "./handlers/tab.ts"
import { transcriptHandlers } from "./handlers/transcript.ts"
import { layerWorktreeServices, worktreeHandlers } from "./handlers/worktree.ts"
import { type ClientOf, newDatabase, testServerFor } from "./test-server.ts"
import { ProjectTerminals } from "../modules/project/usecases/project-terminals.ts"
import { SessionLanguageServers } from "../modules/session/usecases/session-language-servers.ts"
import { SessionTerminals } from "../modules/session/usecases/session-terminals.ts"
import { OpenTerminals } from "../modules/worktree/usecases/open-terminals.ts"

const SessionWorkspaceRpcs = ProjectRpcs.merge(
  SessionRpcs,
  TabRpcs,
  TranscriptRpcs,
  WorktreeRpcs,
  FileRpcs,
)
type Client = ClientOf<typeof SessionWorkspaceRpcs>
const layerWorkspaceServices = layerTabCore().pipe(
  Layer.provideMerge(layerFileOnlyServices),
  Layer.provideMerge(
    Layer.mergeAll(
      layerSessionAdapters,
      layerWorktreeServices,
      layerSettingServices,
      Layer.succeed(SessionTerminals)({
        closeAll: () => Effect.void,
        closeOutside: () => Effect.void,
      }),
      Layer.succeed(OpenTerminals)({ isOpenIn: () => Effect.succeed(false) }),
      Layer.succeed(ProjectTerminals)({ closeAll: () => Effect.void }),
      Layer.succeed(SessionLanguageServers)({ release: () => Effect.void }),
    ),
  ),
  Layer.provideMerge(layerProjectServices),
)
const { withServer: withTestServer } = testServerFor(
  SessionWorkspaceRpcs,
  Layer.mergeAll(
    projectHandlers,
    sessionHandlers,
    tabHandlers,
    transcriptHandlers,
    worktreeHandlers,
    fileHandlers,
  ),
  layerWorkspaceServices,
)

// Real git, several repositories per test.
vi.setConfig({ testTimeout: 10_000 })

const repository = (folder: string) => {
  mkdirSync(folder, { recursive: true })
  git(folder, "init", "--quiet", "-b", "main")
  commit(folder, "first.txt")
}

const workspaceAt = (root: string) => ({
  root,
  worktrees: join(root, "worktrees"),
  workspace: join(root, "ivin.code-workspace"),
  apiApp: join(root, "api", "app"),
  webApp: join(root, "web", "app"),
  notes: join(root, "docs", "notes"),
})

// Each test copies this template: its repositories are made once, not per test.
const copyOfWorkspace = useFolderTemplate((template) => {
  const { apiApp, webApp, notes, workspace } = workspaceAt(template)
  repository(apiApp)
  repository(webApp)
  mkdirSync(notes, { recursive: true })
  writeFileSync(
    workspace,
    JSON.stringify({ folders: [{ path: "api/app" }, { path: "web/app" }, { path: "docs/notes" }] }),
  )
})
const cloneWorkspace = () => workspaceAt(copyOfWorkspace())

const withServer = <A, E>(
  worktrees: string,
  starts: StartInput[],
  use: (client: Client) => Effect.Effect<A, E, WorktreeCleanup>,
  db = newDatabase({ trusted: false }),
) =>
  withTestServer(use, {
    db,
    workingFolderRoot: worktrees,
    turns: [[{ type: "status", status: "idle", raw: null }]],
    scripted: { starts },
  })

const openTrusted = (client: Client, workspace: string) =>
  client["project.open"]({ path: workspace, trust: true })

test("opening a workspace lists its folders in the file's order, and asks once for those not trusted", async () => {
  const { worktrees, workspace, apiApp, webApp, notes } = cloneWorkspace()
  const { refused, opened, afterCancel } = await withServer(worktrees, [], (client) =>
    Effect.gen(function* () {
      const refused = yield* client["project.open"]({ path: workspace }).pipe(Effect.flip)
      const afterCancel = yield* client["project.list"]()
      return { refused, opened: yield* openTrusted(client, workspace), afterCancel }
    }),
  )

  expect(refused).toMatchObject({ _tag: "ProjectNotTrusted", folders: [apiApp, webApp, notes] })
  expect(afterCancel.projects).toEqual([])
  expect(opened.projects[0]).toMatchObject({
    path: workspace,
    name: "ivin",
    workspace: true,
    folders: [apiApp, webApp, notes],
  })
})

test("a folder added to the file appears in the project, and a trusted folder is not asked again", async () => {
  const { root, worktrees, workspace, apiApp } = cloneWorkspace()
  const { reopened, again } = await withServer(worktrees, [], (client) =>
    Effect.gen(function* () {
      yield* openTrusted(client, workspace)
      const extra = join(root, "extra")
      mkdirSync(extra)
      writeFileSync(
        workspace,
        JSON.stringify({ folders: [{ path: "api/app" }, { path: "extra" }] }),
      )
      const reopened = yield* client["project.list"]()
      const again = yield* client["project.open"]({ path: workspace }).pipe(Effect.flip)
      return { reopened, again }
    }),
  )

  expect(reopened.projects[0]?.folders).toEqual([apiApp, join(root, "extra")])
  expect(again).toMatchObject({ folders: [join(root, "extra")] })
})

test("the first message creates one worktree per repository on one branch, the colliding name gets -2", async () => {
  const { worktrees, workspace, apiApp, webApp, notes } = cloneWorkspace()
  const starts: StartInput[] = []
  const sent = await withServer(worktrees, starts, (client) =>
    Effect.gen(function* () {
      yield* openTrusted(client, workspace)
      const session = yield* client["session.create"]({ projectPath: workspace })
      return yield* client["session.sendMessage"]({
        sessionId: session.id,
        messageId: "m1",
        text: "go",
        workingFolder: { kind: "new_worktree" },
      })
    }),
  )

  const branch = `ivin/${sent.id.slice(0, 8)}`
  const folder = join(worktrees, "ivin", `ivin-${sent.id.slice(0, 8)}`)
  expect(sent).toMatchObject({ workingFolder: folder, inWorktree: true, branch, started: true })
  expect(readdirSync(folder).sort()).toEqual(["AGENTS.md", "app", "app-2"])
  expect(readFileSync(join(folder, "AGENTS.md"), "utf8")).toContain(
    `- \`app-2\`: worktree of \`${webApp}\``,
  )
  expect(git(join(folder, "app"), "branch", "--show-current")).toBe(branch)
  expect(git(join(folder, "app-2"), "branch", "--show-current")).toBe(branch)
  expect(git(join(folder, "app"), "rev-parse", "--git-common-dir")).toBe(join(apiApp, ".git"))
  expect(git(join(folder, "app-2"), "rev-parse", "--git-common-dir")).toBe(join(webApp, ".git"))
  expect(starts.map((s) => [s.cwd, s.extraDirectories])).toEqual([
    [folder, [join(folder, "app"), join(folder, "app-2"), notes]],
  ])
})

test("a workspace session's child works in its folder on its branch, or in new worktrees from each one's last commit", async () => {
  const { worktrees, workspace, webApp } = cloneWorkspace()
  const { parent, sharing, continued } = await withServer(worktrees, [], (client) =>
    Effect.gen(function* () {
      yield* openTrusted(client, workspace)
      const { id } = yield* client["session.create"]({ projectPath: workspace })
      const parent = yield* client["session.sendMessage"]({
        sessionId: id,
        messageId: "m1",
        text: "go",
      })
      commit(join(parent.workingFolder, "app"), "work.txt")
      const child = { parentSessionId: id, text: "go" }
      return {
        parent,
        sharing: yield* client["session.createChild"](child),
        continued: yield* client["session.createChild"]({
          ...child,
          workingFolder: { kind: "new_worktree", from: "parent_commit" },
        }),
      }
    }),
  )

  expect(sharing).toMatchObject({ workingFolder: parent.workingFolder, branch: parent.branch })
  expect(continued.workingFolder).not.toBe(parent.workingFolder)
  const headOf = (folder: string) => git(folder, "rev-parse", "HEAD")
  expect(headOf(join(continued.workingFolder, "app"))).toBe(
    headOf(join(parent.workingFolder, "app")),
  )
  expect(headOf(join(continued.workingFolder, "app-2"))).toBe(headOf(webApp))
})

test("each worktree of the working folder gets the ignored files its own project folder's .worktreeinclude lists", async () => {
  const { worktrees, workspace, apiApp, webApp } = cloneWorkspace()
  for (const [folder, text] of [
    [apiApp, "API=1"],
    [webApp, "WEB=1"],
  ] as const) {
    writeFileSync(join(folder, ".git", "info", "exclude"), ".env\n")
    writeFileSync(join(folder, ".worktreeinclude"), ".env\n")
    writeFileSync(join(folder, ".env"), text)
  }
  const sent = await withServer(worktrees, [], (client) =>
    Effect.gen(function* () {
      yield* openTrusted(client, workspace)
      const session = yield* client["session.create"]({ projectPath: workspace })
      return yield* client["session.sendMessage"]({
        sessionId: session.id,
        messageId: "m1",
        text: "go",
        workingFolder: { kind: "new_worktree" },
      })
    }),
  )

  expect(readFileSync(join(sent.workingFolder, "app", ".env"), "utf8")).toBe("API=1")
  expect(readFileSync(join(sent.workingFolder, "app-2", ".env"), "utf8")).toBe("WEB=1")
})

test("when one worktree cannot be created, no folder is left and the message is not sent", async () => {
  const { root, worktrees, workspace, apiApp } = cloneWorkspace()
  const empty = join(root, "empty")
  mkdirSync(empty)
  git(empty, "init", "--quiet", "-b", "main")
  writeFileSync(workspace, JSON.stringify({ folders: [{ path: "api/app" }, { path: "empty" }] }))
  const starts: StartInput[] = []
  const { error, session } = await withServer(worktrees, starts, (client) =>
    Effect.gen(function* () {
      yield* openTrusted(client, workspace)
      const created = yield* client["session.create"]({ projectPath: workspace })
      const error = yield* client["session.sendMessage"]({
        sessionId: created.id,
        messageId: "m1",
        text: "go",
        workingFolder: { kind: "new_worktree" },
      }).pipe(Effect.flip)
      return { error, session: created }
    }),
  )

  expect(error).toMatchObject({ _tag: "WorktreeNotCreated" })
  expect(starts).toEqual([])
  expect(existsSync(join(worktrees, "ivin", `ivin-${session.id.slice(0, 8)}`))).toBe(false)
  expect(git(apiApp, "worktree", "list", "--porcelain").match(/^worktree /gm)).toHaveLength(1)
})

test("a project folder whose origin cannot be fetched is named in the error and the transcript", async () => {
  const { root, worktrees, workspace } = cloneWorkspace()
  const broken = join(root, "broken")
  repository(broken)
  git(broken, "remote", "add", "origin", join(root, "missing.git"))
  writeFileSync(workspace, JSON.stringify({ folders: [{ path: "api/app" }, { path: "broken" }] }))
  const { error, items } = await withServer(worktrees, [], (client) =>
    Effect.gen(function* () {
      yield* openTrusted(client, workspace)
      const created = yield* client["session.create"]({ projectPath: workspace })
      const error = yield* client["session.sendMessage"]({
        sessionId: created.id,
        messageId: "m1",
        text: "go",
        workingFolder: { kind: "new_worktree" },
      }).pipe(Effect.flip)
      const { items } = yield* client["transcript.getItems"]({
        sessionId: created.id,
        position: null,
        before: 100,
        after: 0,
      })
      return { error, items }
    }),
  )

  expect(error).toMatchObject({ _tag: "WorktreeNotCreated", reason: "git", folder: broken })
  expect(items).toMatchObject([
    { type: "error", message: expect.stringMatching(new RegExp(`^${broken}: .*fetch`)) },
  ])
})

test("before the first message, Files shows only the project folders, though they share a parent holding another", async () => {
  const { root, worktrees, workspace } = cloneWorkspace()
  const shared = join(root, "shared")
  repository(join(shared, "api"))
  repository(join(shared, "web"))
  mkdirSync(join(shared, "other"))
  writeFileSync(
    workspace,
    JSON.stringify({ folders: [{ path: "shared/web" }, { path: "shared/api" }] }),
  )
  const starts: StartInput[] = []
  const { created, top, inside, file, files, sent } = await withServer(
    worktrees,
    starts,
    (client) =>
      Effect.gen(function* () {
        yield* openTrusted(client, workspace)
        const created = yield* client["session.create"]({ projectPath: workspace })
        const sessionId = created.id
        const top = yield* client["file.listFolder"]({ sessionId, path: "" })
        const inside = yield* client["file.listFolder"]({ sessionId, path: "api" })
        const file = yield* client["file.readFile"]({ sessionId, path: "web/first.txt" })
        const files = yield* client["file.listFiles"]({ sessionId })
        const sent = yield* client["session.sendMessage"]({
          sessionId,
          messageId: "m1",
          text: "go",
        })
        return { created, top, inside, file, files, sent }
      }),
  )

  expect(created).toMatchObject({ workingFolder: workspace, inWorktree: false, branch: null })
  expect(top.map((entry) => entry.name)).toEqual(["web", "api"])
  expect(inside.map((entry) => entry.name)).toEqual(["first.txt"])
  expect(file).toMatchObject({ kind: "text" })
  expect(files).toMatchObject({ paths: ["api/first.txt", "web/first.txt"] })
  const folder = join(worktrees, "ivin", `ivin-${sent.id.slice(0, 8)}`)
  expect(sent).toMatchObject({ workingFolder: folder, inWorktree: true })
  expect(readdirSync(folder).sort()).toEqual(["AGENTS.md", "api", "web"])
  expect(starts.map((s) => s.cwd)).toEqual([folder])
})

test("a first message on the checkout choice still creates the working folder", async () => {
  const { worktrees, workspace } = cloneWorkspace()
  const sent = await withServer(worktrees, [], (client) =>
    Effect.gen(function* () {
      yield* openTrusted(client, workspace)
      const created = yield* client["session.create"]({ projectPath: workspace })
      return yield* client["session.sendMessage"]({
        sessionId: created.id,
        messageId: "m1",
        text: "go",
        workingFolder: { kind: "checkout" },
      })
    }),
  )

  expect(sent).toMatchObject({ inWorktree: true, branch: `ivin/${sent.id.slice(0, 8)}` })
})

test("a workspace with no repository is no repository in Changes, and starts in its first folder with the others as extra directories", async () => {
  const { root, worktrees, workspace, notes } = cloneWorkspace()
  const other = join(root, "other")
  mkdirSync(other)
  writeFileSync(workspace, JSON.stringify({ folders: [{ path: "docs/notes" }, { path: "other" }] }))
  const starts: StartInput[] = []
  const { changes, sent } = await withServer(worktrees, starts, (client) =>
    Effect.gen(function* () {
      yield* openTrusted(client, workspace)
      const created = yield* client["session.create"]({ projectPath: workspace })
      const changes = yield* client["file.listChanges"]({ sessionId: created.id })
      const sent = yield* client["session.sendMessage"]({
        sessionId: created.id,
        messageId: "m1",
        text: "go",
      })
      return { changes, sent }
    }),
  )

  expect(changes).toEqual({ kind: "not_repository" })
  expect(sent).toMatchObject({ workingFolder: notes, inWorktree: false })
  expect(starts.map((s) => [s.cwd, s.extraDirectories])).toEqual([[notes, [other]]])
})

test("a turn's edits in two repositories are listed under each repository, and read and discarded there", async () => {
  const { worktrees, workspace } = cloneWorkspace()
  const { changes, diff, after, status } = await withServer(worktrees, [], (client) =>
    Effect.gen(function* () {
      yield* openTrusted(client, workspace)
      const session = yield* client["session.create"]({ projectPath: workspace })
      const sent = yield* client["session.sendMessage"]({
        sessionId: session.id,
        messageId: "m1",
        text: "go",
        workingFolder: { kind: "new_worktree" },
      })
      writeFileSync(join(sent.workingFolder, "app", "first.txt"), "edited in api\n")
      writeFileSync(join(sent.workingFolder, "app-2", "new.txt"), "new in web\n")
      const changes = yield* client["file.listChanges"]({ sessionId: sent.id })
      const diff = yield* client["file.readDiff"]({ sessionId: sent.id, path: "app/first.txt" })
      const status = yield* client["file.gitStatus"]({ sessionId: sent.id })
      yield* client["file.discardChanges"]({ sessionId: sent.id, paths: ["app-2/new.txt"] })
      const after = yield* client["file.listChanges"]({ sessionId: sent.id })
      return { changes, diff, after, status }
    }),
  )

  expect(changes).toMatchObject({ kind: "listed", repositories: ["app", "app-2"] })
  expect(changes.kind === "listed" && changes.changes.map((c) => [c.path, c.status])).toEqual([
    ["app/first.txt", "modified"],
    ["app-2/new.txt", "untracked"],
  ])
  expect(diff).toMatchObject({ kind: "text", status: "modified" })
  expect(status.map((entry) => entry.path).sort()).toEqual(["app-2/new.txt", "app/first.txt"])
  expect(after.kind === "listed" && after.changes.map((c) => c.path)).toEqual(["app/first.txt"])
})

test("the commits of each repository are listed under it, with a diff read there", async () => {
  const { root, worktrees, workspace, apiApp, webApp } = cloneWorkspace()
  for (const repo of [apiApp, webApp]) {
    const bare = `${repo}-origin.git`
    git(root, "init", "--quiet", "--bare", "-b", "main", bare)
    git(repo, "remote", "add", "origin", bare)
    git(repo, "push", "--quiet", "origin", "main")
    git(repo, "remote", "set-head", "origin", "main")
  }
  const { committed, diff } = await withServer(worktrees, [], (client) =>
    Effect.gen(function* () {
      yield* openTrusted(client, workspace)
      const session = yield* client["session.create"]({ projectPath: workspace })
      const sent = yield* client["session.sendMessage"]({
        sessionId: session.id,
        messageId: "m1",
        text: "go",
        workingFolder: { kind: "new_worktree" },
      })
      commit(join(sent.workingFolder, "app"), "api.txt")
      commit(join(sent.workingFolder, "app-2"), "web.txt")
      const committed = yield* client["file.listCommittedChanges"]({ sessionId: sent.id })
      const diff = yield* client["file.readCommittedDiff"]({
        sessionId: sent.id,
        path: "app-2/web.txt",
      })
      return { committed, diff }
    }),
  )

  expect(committed).toMatchObject({ kind: "listed", base: "origin/main" })
  expect(committed.kind === "listed" && committed.changes.map((c) => [c.path, c.status])).toEqual([
    ["app-2/web.txt", "added"],
    ["app/api.txt", "added"],
  ])
  expect(diff).toMatchObject({ kind: "text", status: "added", added: 1 })
})

test("each repository is listed with its own branch, and a base picked for one applies to it alone", async () => {
  const { root, worktrees, workspace, apiApp, webApp } = cloneWorkspace()
  for (const repo of [apiApp, webApp]) {
    const bare = `${repo}-origin.git`
    git(root, "init", "--quiet", "--bare", "-b", "main", bare)
    git(repo, "remote", "add", "origin", bare)
    git(repo, "push", "--quiet", "origin", "main")
    git(repo, "remote", "set-head", "origin", "main")
  }
  git(apiApp, "switch", "--quiet", "-c", "release")
  commit(apiApp, "release.txt")
  git(apiApp, "push", "--quiet", "origin", "release")
  git(apiApp, "switch", "--quiet", "main")
  commit(apiApp, "later.txt")
  git(apiApp, "push", "--quiet", "origin", "main")
  const { committed, branch, branches } = await withServer(worktrees, [], (client) =>
    Effect.gen(function* () {
      yield* openTrusted(client, workspace)
      const session = yield* client["session.create"]({ projectPath: workspace })
      const sent = yield* client["session.sendMessage"]({
        sessionId: session.id,
        messageId: "m1",
        text: "go",
        workingFolder: { kind: "new_worktree" },
      })
      git(join(sent.workingFolder, "app"), "switch", "--quiet", "-c", "feat/api")
      commit(join(sent.workingFolder, "app"), "api.txt")
      commit(join(sent.workingFolder, "app-2"), "web.txt")
      const committed = yield* client["file.listCommittedChanges"]({
        sessionId: sent.id,
        bases: { app: "origin/release" },
      })
      const branches = yield* client["file.listBaseBranches"]({
        sessionId: sent.id,
        repository: "app-2",
      })
      return { committed, branch: sent.branch, branches }
    }),
  )

  expect(branches.origin).toEqual(["main"])
  expect(committed.kind === "listed" && committed.repositories).toEqual([
    {
      name: "app",
      branch: "feat/api",
      listing: {
        kind: "listed",
        base: "origin/release",
        automatic: { base: "origin/main" },
        changes: [
          expect.objectContaining({ path: "app/api.txt" }),
          expect.objectContaining({ path: "app/later.txt" }),
        ],
      },
    },
    {
      name: "app-2",
      branch,
      listing: {
        kind: "listed",
        base: "origin/main",
        automatic: { base: "origin/main" },
        changes: [expect.objectContaining({ path: "app-2/web.txt" })],
      },
    },
  ])
})

test("a repository that cannot list its commits is left out while another can", async () => {
  const { root, worktrees, workspace, apiApp } = cloneWorkspace()
  const bare = `${apiApp}-origin.git`
  git(root, "init", "--quiet", "--bare", "-b", "main", bare)
  git(apiApp, "remote", "add", "origin", bare)
  git(apiApp, "push", "--quiet", "origin", "main")
  git(apiApp, "remote", "set-head", "origin", "main")
  const committed = await withServer(worktrees, [], (client) =>
    Effect.gen(function* () {
      yield* openTrusted(client, workspace)
      const session = yield* client["session.create"]({ projectPath: workspace })
      const sent = yield* client["session.sendMessage"]({
        sessionId: session.id,
        messageId: "m1",
        text: "go",
        workingFolder: { kind: "new_worktree" },
      })
      commit(join(sent.workingFolder, "app"), "api.txt")
      commit(join(sent.workingFolder, "app-2"), "web.txt")
      return yield* client["file.listCommittedChanges"]({ sessionId: sent.id })
    }),
  )

  expect(committed.kind === "listed" && committed.changes.map((c) => c.path)).toEqual([
    "app/api.txt",
  ])
})

const withOrigins = (root: string, apiApp: string, webApp: string) => {
  for (const repo of [apiApp, webApp]) {
    const bare = `${repo}-origin.git`
    git(root, "init", "--quiet", "--bare", "-b", "main", bare)
    git(repo, "remote", "add", "origin", bare)
    git(repo, "push", "--quiet", "origin", "main")
    git(repo, "remote", "set-head", "origin", "main")
  }
}

const sendFirst = (client: Client, sessionId: string, workingFolder?: WorkingFolderChoice) =>
  client["session.sendMessage"]({
    sessionId,
    messageId: crypto.randomUUID(),
    text: "go",
    ...(workingFolder !== undefined && { workingFolder }),
  })

test("picking one project folder runs the agent there, with the other project folders as extra directories", async () => {
  const { root, worktrees, workspace, apiApp, webApp, notes } = cloneWorkspace()
  const starts: StartInput[] = []
  const { sent, picked, refused } = await withServer(worktrees, starts, (client) =>
    Effect.gen(function* () {
      yield* openTrusted(client, workspace)
      const first = yield* client["session.create"]({ projectPath: workspace })
      const sent = yield* sendFirst(client, first.id, { kind: "checkout", path: webApp })
      const second = yield* client["session.create"]({ projectPath: workspace })
      const picked = yield* client["session.pickWorkingFolder"]({
        sessionId: second.id,
        workingFolder: { kind: "checkout", path: apiApp },
      })
      yield* sendFirst(client, second.id)
      const third = yield* client["session.create"]({ projectPath: workspace })
      const refused = yield* sendFirst(client, third.id, {
        kind: "checkout",
        path: root,
      }).pipe(Effect.flip)
      return { sent, picked, refused }
    }),
  )

  expect(sent).toMatchObject({ workingFolder: webApp, inWorktree: false, branch: "main" })
  expect(picked).toMatchObject({ workingFolder: apiApp, inWorktree: false, branch: "main" })
  expect(starts.map((s) => [s.cwd, s.extraDirectories])).toEqual([
    [webApp, [apiApp, notes]],
    [apiApp, [webApp, notes]],
  ])
  expect(refused).toMatchObject({ _tag: "WorktreeNotCreated", reason: "not_a_project_folder" })
  expect(existsSync(join(worktrees, "ivin"))).toBe(false)
})

test("the workspace's working folders are listed with their branch, and picking one reuses it", async () => {
  const { worktrees, workspace, apiApp, notes } = cloneWorkspace()
  const starts: StartInput[] = []
  const { first, listed, reused, picked } = await withServer(worktrees, starts, (client) =>
    Effect.gen(function* () {
      yield* openTrusted(client, workspace)
      const created = yield* client["session.create"]({ projectPath: workspace })
      const first = yield* sendFirst(client, created.id, { kind: "new_worktree" })
      git(join(first.workingFolder, "app-2"), "switch", "--quiet", "-c", "feat/web")
      const listed = yield* client["worktree.list"]({ projectPath: workspace })
      git(join(first.workingFolder, "app-2"), "switch", "--quiet", first.branch!)
      const second = yield* client["session.create"]({ projectPath: workspace })
      const reused = yield* sendFirst(client, second.id, {
        kind: "existing_worktree",
        path: first.workingFolder,
      })
      const third = yield* client["session.create"]({ projectPath: workspace })
      const picked = yield* client["session.pickWorkingFolder"]({
        sessionId: third.id,
        workingFolder: { kind: "existing_worktree", path: first.workingFolder },
      })
      return { first, listed, reused, picked }
    }),
  )

  expect(listed).toEqual([
    {
      path: first.workingFolder,
      branch: null,
      repositories: [
        { name: "app", branch: first.branch },
        { name: "app-2", branch: "feat/web" },
      ],
    },
  ])
  for (const session of [reused, picked]) {
    expect(session).toMatchObject({
      workingFolder: first.workingFolder,
      inWorktree: true,
      branch: first.branch,
    })
  }
  expect(readdirSync(join(worktrees, "ivin"))).toEqual([folderName(first.workingFolder)])
  expect(git(apiApp, "worktree", "list", "--porcelain").match(/^worktree /gm)).toHaveLength(2)
  const inside = [join(first.workingFolder, "app"), join(first.workingFolder, "app-2"), notes]
  expect(starts.map((s) => [s.cwd, s.extraDirectories])).toEqual([
    [first.workingFolder, inside],
    [first.workingFolder, inside],
  ])
})

test("a working folder of several repositories lists the agent commands with its worktrees as extra directories", async () => {
  const { worktrees, workspace, notes } = cloneWorkspace()
  const asked: (readonly [string, readonly string[]])[] = []
  const session = await withTestServer(
    (client) =>
      Effect.gen(function* () {
        yield* openTrusted(client, workspace)
        const created = yield* client["session.create"]({ projectPath: workspace })
        const sent = yield* sendFirst(client, created.id, { kind: "new_worktree" })
        yield* client["session.listAgentCommands"]({ sessionId: sent.id })
        return sent
      }),
    {
      db: newDatabase({ trusted: false }),
      workingFolderRoot: worktrees,
      turns: [[{ type: "status", status: "idle", raw: null }]],
      scripted: {
        listCommands: (cwd, extraDirectories) =>
          Effect.sync(() => (asked.push([cwd, extraDirectories]), [])),
      },
    },
  )

  expect(asked).toEqual([
    [
      session.workingFolder,
      [join(session.workingFolder, "app"), join(session.workingFolder, "app-2"), notes],
    ],
  ])
})

test("closing the tabs removes a working folder whose worktrees are all merged, and keeps one with an unmerged worktree", async () => {
  const { root, worktrees, workspace, apiApp, webApp } = cloneWorkspace()
  withOrigins(root, apiApp, webApp)
  const { merged, unmerged } = await withServer(worktrees, [], (client) =>
    Effect.gen(function* () {
      yield* openTrusted(client, workspace)
      const start = Effect.gen(function* () {
        const created = yield* client["session.create"]({ projectPath: workspace })
        yield* client["tab.open"]({ sessionId: created.id })
        return yield* sendFirst(client, created.id, { kind: "new_worktree" })
      })
      const merged = yield* start
      const unmerged = yield* start
      commit(join(merged.workingFolder, "app"), "api.txt")
      git(join(merged.workingFolder, "app"), "push", "--quiet", "origin", "HEAD:main")
      commit(join(unmerged.workingFolder, "app"), "api.txt")
      // The first push moved main: the same commit made in another second has another hash.
      git(join(unmerged.workingFolder, "app"), "pull", "--quiet", "--rebase", "origin", "main")
      git(join(unmerged.workingFolder, "app"), "push", "--quiet", "origin", "HEAD:main")
      commit(join(unmerged.workingFolder, "app-2"), "web.txt")
      for (const session of [merged, unmerged])
        yield* client["tab.close"]({ sessionId: session.id })
      yield* (yield* WorktreeCleanup).settled
      return { merged, unmerged }
    }),
  )

  expect(existsSync(merged.workingFolder)).toBe(false)
  expect(existsSync(unmerged.workingFolder)).toBe(true)
  expect(git(apiApp, "worktree", "list", "--porcelain").match(/^worktree /gm)).toHaveLength(2)
  expect(git(webApp, "worktree", "list", "--porcelain").match(/^worktree /gm)).toHaveLength(2)
  for (const repository of [apiApp, webApp])
    expect(git(repository, "branch", "--format=%(refname:short)").split("\n")).toEqual([
      unmerged.branch,
      "main",
    ])
}, 20_000)

const startWithTab = (client: Client, workspace: string) =>
  Effect.gen(function* () {
    const created = yield* client["session.create"]({ projectPath: workspace })
    yield* client["tab.open"]({ sessionId: created.id })
    return yield* sendFirst(client, created.id, { kind: "new_worktree" })
  })

const closeTab = (client: Client, sessionId: string) =>
  Effect.gen(function* () {
    yield* client["tab.close"]({ sessionId })
    yield* (yield* WorktreeCleanup).settled
  })

test("a merged working folder whose AGENTS.md was edited is kept, and one as ivin wrote it goes after the workspace's folders are reordered", async () => {
  const { root, worktrees, workspace, apiApp, webApp } = cloneWorkspace()
  withOrigins(root, apiApp, webApp)
  const { edited, untouched } = await withServer(worktrees, [], (client) =>
    Effect.gen(function* () {
      yield* openTrusted(client, workspace)
      const edited = yield* startWithTab(client, workspace)
      const untouched = yield* startWithTab(client, workspace)
      appendFileSync(join(edited.workingFolder, "AGENTS.md"), "- run the tests\n")
      writeFileSync(
        workspace,
        JSON.stringify({ folders: [{ path: "web/app" }, { path: "api/app" }] }),
      )
      yield* closeTab(client, edited.id)
      yield* closeTab(client, untouched.id)
      return { edited, untouched }
    }),
  )

  expect(readdirSync(edited.workingFolder).sort()).toEqual(["AGENTS.md", "app", "app-2"])
  expect(existsSync(untouched.workingFolder)).toBe(false)
}, 20_000)

test("a merged working folder git would refuse to remove is left whole, its session still in it", async () => {
  const { root, worktrees, workspace, apiApp, webApp } = cloneWorkspace()
  withOrigins(root, apiApp, webApp)
  const { session, listed } = await withServer(worktrees, [], (client) =>
    Effect.gen(function* () {
      yield* openTrusted(client, workspace)
      const session = yield* startWithTab(client, workspace)
      git(webApp, "worktree", "lock", join(session.workingFolder, "app-2"))
      yield* closeTab(client, session.id)
      return { session, listed: yield* client["session.list"]({ projectPath: workspace }) }
    }),
  )

  expect(readdirSync(session.workingFolder).sort()).toEqual(["AGENTS.md", "app", "app-2"])
  expect(listed).toMatchObject([{ id: session.id, workingFolderDeleted: false }])
}, 20_000)

test("a removal that fails partway leaves a folder no agent runs in, and the next check finishes it", async () => {
  const { root, worktrees, workspace, apiApp, webApp } = cloneWorkspace()
  withOrigins(root, apiApp, webApp)
  // Git deletes the worktree's files, then fails to forget it.
  const gitWorktrees = join(apiApp, ".git", "worktrees")
  const starts: StartInput[] = []
  const { session, left, listed, refused } = await withServer(worktrees, starts, (client) =>
    Effect.gen(function* () {
      yield* openTrusted(client, workspace)
      const session = yield* startWithTab(client, workspace)
      chmodSync(gitWorktrees, 0o555)
      yield* closeTab(client, session.id)
      const left = readdirSync(session.workingFolder)
      const listed = yield* client["session.list"]({ projectPath: workspace })
      const refused = yield* sendFirst(client, session.id).pipe(Effect.flip)
      chmodSync(gitWorktrees, 0o755)
      yield* (yield* WorktreeCleanup).checkAllProjects(0)
      return { session, left, listed, refused }
    }),
  )

  expect(left).toEqual(["app-2"])
  expect(listed).toMatchObject([{ id: session.id, workingFolderDeleted: true }])
  expect(refused).toMatchObject({ _tag: "WorkingFolderDeleted" })
  expect(starts).toHaveLength(1)
  expect(existsSync(session.workingFolder)).toBe(false)
}, 20_000)

test("the check removes the empty folders under the workspace's folder, and keeps those holding anything", async () => {
  const { worktrees, workspace } = cloneWorkspace()
  const empty = join(worktrees, "ivin", "ivin-empty")
  const holding = join(worktrees, "ivin", "ivin-holding")
  mkdirSync(empty, { recursive: true })
  mkdirSync(join(holding, "notes"), { recursive: true })
  await withServer(worktrees, [], (client) =>
    Effect.gen(function* () {
      yield* openTrusted(client, workspace)
      yield* (yield* WorktreeCleanup).checkAllProjects(0)
    }),
  )

  expect(existsSync(empty)).toBe(false)
  expect(existsSync(holding)).toBe(true)
})

test("deleting a working folder deletes its worktree and branch in each repository, and names files outside them first", async () => {
  const { root, worktrees, workspace, apiApp, webApp } = cloneWorkspace()
  withOrigins(root, apiApp, webApp)
  const { session, state, locked, lockedKept, kept, deleted, after } = await withServer(
    worktrees,
    [],
    (client) =>
      Effect.gen(function* () {
        yield* openTrusted(client, workspace)
        const created = yield* client["session.create"]({ projectPath: workspace })
        yield* client["tab.open"]({ sessionId: created.id })
        const session = yield* sendFirst(client, created.id, { kind: "new_worktree" })
        mkdirSync(join(session.workingFolder, "notes", "deep"), { recursive: true })
        writeFileSync(join(session.workingFolder, "notes", "deep", "a.md"), "a")
        writeFileSync(join(session.workingFolder, "b.md"), "b")
        writeFileSync(join(session.workingFolder, "app-2", "c.md"), "c")
        yield* client["tab.close"]({ sessionId: session.id })
        yield* (yield* WorktreeCleanup).settled
        const states = client["worktree.listStates"]({ projectPath: workspace }).pipe(
          Stream.runLast,
          Effect.map((last) =>
            Option.getOrThrow(last).worktrees.filter((w): w is WorktreeState => !("unread" in w)),
          ),
        )
        const remove = (worktrees: readonly WorktreeState[]) =>
          client["worktree.delete"]({ projectPath: workspace, worktrees }).pipe(Stream.runCollect)
        const state = yield* states
        git(webApp, "worktree", "lock", join(session.workingFolder, "app-2"))
        const locked = yield* remove(state)
        const lockedKept = existsSync(join(session.workingFolder, "app"))
        git(webApp, "worktree", "unlock", join(session.workingFolder, "app-2"))
        // Outside the worktrees too, a file is compared by more than its count.
        writeFileSync(join(session.workingFolder, "notes", "deep", "a.md"), "longer")
        utimesSync(join(session.workingFolder, "notes", "deep", "a.md"), 1, 1)
        const kept = yield* remove(state)
        return {
          session,
          state,
          locked,
          lockedKept,
          kept,
          deleted: yield* remove(yield* states),
          after: yield* states,
        }
      }),
  )

  expect(state).toMatchObject([
    { path: session.workingFolder, canGo: false, loss: { uncommittedFiles: 3, commits: 0 } },
  ])
  expect(locked).toMatchObject([{ _tag: "kept", reason: { _tag: "locked" } }])
  expect(lockedKept).toBe(true)
  expect(kept).toMatchObject([{ _tag: "kept", reason: { _tag: "changed" } }])
  expect(deleted).toMatchObject([{ _tag: "deleted", branchesKept: [] }])
  expect(after).toEqual([])
  expect(existsSync(session.workingFolder)).toBe(false)
  for (const repository of [apiApp, webApp]) {
    expect(git(repository, "worktree", "list", "--porcelain")).not.toContain(session.workingFolder)
    expect(git(repository, "branch", "--format=%(refname:short)")).toBe("main")
  }
}, 20_000)

test("one project folder offers a project's own choices: a new worktree, an existing worktree, another branch", async () => {
  const { root, worktrees, workspace, apiApp, webApp, notes } = cloneWorkspace()
  git(webApp, "branch", "feat/older")
  const older = join(root, "web-older")
  git(webApp, "worktree", "add", "--quiet", older, "feat/older")
  git(apiApp, "branch", "feat/api")
  const starts: StartInput[] = []
  const { created, reused, picked, files } = await withServer(worktrees, starts, (client) =>
    Effect.gen(function* () {
      yield* openTrusted(client, workspace)
      const first = yield* client["session.create"]({ projectPath: workspace })
      const created = yield* sendFirst(client, first.id, { kind: "new_worktree", folder: webApp })
      const second = yield* client["session.create"]({ projectPath: workspace })
      const reused = yield* sendFirst(client, second.id, {
        kind: "existing_worktree",
        path: older,
      })
      const third = yield* client["session.create"]({ projectPath: workspace })
      yield* client["session.pickWorkingFolder"]({
        sessionId: third.id,
        workingFolder: { kind: "checkout", path: apiApp },
      })
      const files = yield* client["file.listFolder"]({ sessionId: third.id, path: "" })
      const picked = yield* client["session.pickBranch"]({
        sessionId: third.id,
        name: "feat/api",
        remote: false,
      })
      return { created, reused, picked, files }
    }),
  )

  expect(created).toMatchObject({ inWorktree: true, branch: `ivin/${created.id.slice(0, 8)}` })
  expect(created.workingFolder.startsWith(`${webApp}/.worktrees/`)).toBe(true)
  expect(existsSync(join(worktrees, "ivin"))).toBe(false)
  expect(reused).toMatchObject({ workingFolder: older, inWorktree: true, branch: "feat/older" })
  expect(picked).toMatchObject({ workingFolder: apiApp, inWorktree: false, branch: "feat/api" })
  expect(git(apiApp, "branch", "--show-current")).toBe("feat/api")
  expect(files.map((entry) => entry.name)).toEqual(["first.txt"])
  expect(starts.map((s) => [s.cwd, s.extraDirectories])).toEqual([
    [created.workingFolder, [apiApp, notes]],
    [older, [apiApp, notes]],
  ])
})

test("closing the tab removes the merged worktree of one project folder, and leaves that folder's other worktrees", async () => {
  const { root, worktrees, workspace, apiApp, webApp } = cloneWorkspace()
  withOrigins(root, apiApp, webApp)
  const other = join(webApp, ".worktrees", "other")
  git(webApp, "worktree", "add", "--quiet", "-b", "other", other)
  // Merged and clean: a single-folder project's cleanup would sweep it.
  commit(other, "other.txt")
  git(other, "push", "--quiet", "origin", "HEAD:main")
  const { session } = await withServer(worktrees, [], (client) =>
    Effect.gen(function* () {
      yield* openTrusted(client, workspace)
      const created = yield* client["session.create"]({ projectPath: workspace })
      yield* client["tab.open"]({ sessionId: created.id })
      const session = yield* sendFirst(client, created.id, {
        kind: "new_worktree",
        folder: webApp,
      })
      commit(session.workingFolder, "web.txt")
      git(session.workingFolder, "pull", "--quiet", "--rebase", "origin", "main")
      git(session.workingFolder, "push", "--quiet", "origin", "HEAD:main")
      yield* client["tab.close"]({ sessionId: session.id })
      yield* (yield* WorktreeCleanup).settled
      return { session }
    }),
  )

  expect(existsSync(session.workingFolder)).toBe(false)
  expect(existsSync(other)).toBe(true)
}, 20_000)

test("the background check of a workspace's project folder, opened alone too, keeps the merged worktree a workspace tab is open on", async () => {
  const { root, worktrees, workspace, apiApp, webApp } = cloneWorkspace()
  withOrigins(root, apiApp, webApp)
  const { session } = await withServer(worktrees, [], (client) =>
    Effect.gen(function* () {
      yield* openTrusted(client, workspace)
      yield* client["project.open"]({ path: webApp, trust: true })
      const created = yield* client["session.create"]({ projectPath: workspace })
      yield* client["tab.open"]({ sessionId: created.id })
      const session = yield* sendFirst(client, created.id, {
        kind: "new_worktree",
        folder: webApp,
      })
      commit(session.workingFolder, "web.txt")
      git(webApp, "merge", "--quiet", "--no-ff", "-m", "merge", session.branch!)
      git(webApp, "push", "--quiet", "origin", "main")
      yield* (yield* WorktreeCleanup).checkAllProjects(0)
      return { session }
    }),
  )

  expect(existsSync(session.workingFolder)).toBe(true)
}, 20_000)

const folderName = (path: string) => path.slice(path.lastIndexOf("/") + 1)

test("listing above a workspace starts from the parent of its first project folder", async () => {
  const { root, worktrees, workspace } = cloneWorkspace()
  const listed = await withServer(worktrees, [], (client) =>
    Effect.gen(function* () {
      yield* openTrusted(client, workspace)
      const session = yield* client["session.create"]({ projectPath: workspace })
      return yield* client["file.listOutsideFolder"]({ sessionId: session.id, path: "../" })
    }),
  )

  expect(listed.folder).toBe(join(root, "api"))
  expect(listed.entries.map((entry) => entry.name)).toEqual(["app"])
})

test("before its first message a workspace session lists the agent commands in its first project folder, or in the one picked", async () => {
  const { worktrees, workspace, apiApp, webApp, notes } = cloneWorkspace()
  const asked: (readonly [string, readonly string[]])[] = []
  await withTestServer(
    (client) =>
      Effect.gen(function* () {
        yield* openTrusted(client, workspace)
        const created = yield* client["session.create"]({ projectPath: workspace })
        yield* client["session.listAgentCommands"]({ sessionId: created.id })
        yield* client["session.pickWorkingFolder"]({
          sessionId: created.id,
          workingFolder: { kind: "checkout", path: webApp },
        })
        yield* client["session.listAgentCommands"]({ sessionId: created.id })
      }),
    {
      db: newDatabase({ trusted: false }),
      workingFolderRoot: worktrees,
      scripted: {
        listCommands: (cwd, extraDirectories) =>
          Effect.sync(() => (asked.push([cwd, extraDirectories]), [])),
      },
    },
  )

  expect(asked).toEqual([
    [apiApp, [webApp, notes]],
    [webApp, [apiApp, notes]],
  ])
})
