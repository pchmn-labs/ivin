import { Effect } from "effect"
import { mkdirSync, mkdtempSync, realpathSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterEach, beforeEach, expect, test, vi } from "vitest"
import { git } from "./git-fixture.ts"
import { commitAll, write } from "./test-file-repo.ts"
import { withServer } from "./test-server.ts"

vi.setConfig({ testTimeout: 15_000 })

let root: string
let project: string
let worktree: string

beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), "ivin-browsable-")))
  project = join(root, "project")
  worktree = join(root, "feature-tree")
  mkdirSync(project)
  git(project, "init", "--quiet", "-b", "main")
  write(join(project, "main.txt"), "main")
  commitAll(project)
  git(project, "worktree", "add", "--quiet", "-b", "feature", worktree)
  write(join(worktree, "feature.txt"), "feature")
})

afterEach(() => rmSync(root, { recursive: true, force: true }))

test("lists the checkout, then its worktrees with their branches", async () => {
  const folders = await withServer((client) =>
    Effect.gen(function* () {
      const { id } = yield* client["session.create"]({ projectPath: project })
      return yield* client["file.listBrowsableFolders"]({ sessionId: id })
    }),
  )
  expect(folders).toEqual([
    { path: project, branch: "main" },
    { path: worktree, branch: "feature" },
  ])
})

test("acts in a worktree of the project when given its folder, and refuses any other folder", async () => {
  const result = await withServer((client) =>
    Effect.gen(function* () {
      const { id } = yield* client["session.create"]({ projectPath: project })
      const names = (entries: ReadonlyArray<{ name: string }>) => entries.map((e) => e.name)
      const own = yield* client["file.listFolder"]({ sessionId: id, path: "" })
      const other = yield* client["file.listFolder"]({
        sessionId: id,
        path: "",
        folder: worktree,
      })
      const read = yield* client["file.readFile"]({
        sessionId: id,
        path: "feature.txt",
        folder: worktree,
      })
      const refused = yield* client["file.listFolder"]({
        sessionId: id,
        path: "",
        folder: root,
      }).pipe(Effect.catch((error) => Effect.succeed(error._tag)))
      return { own: names(own), other: names(other), read: read.kind, refused }
    }),
  )
  expect(result.own).toContain("main.txt")
  expect(result.own).not.toContain("feature.txt")
  expect(result.other).toContain("feature.txt")
  expect(result.read).toBe("text")
  expect(result.refused).toBe("FolderNotBrowsable")
})

test("lists only the working folder outside a git repository", async () => {
  const plain = join(root, "plain")
  mkdirSync(plain)
  const folders = await withServer((client) =>
    Effect.gen(function* () {
      const { id } = yield* client["session.create"]({ projectPath: plain })
      return yield* client["file.listBrowsableFolders"]({ sessionId: id })
    }),
  )
  expect(folders).toEqual([{ path: plain, branch: null }])
})
