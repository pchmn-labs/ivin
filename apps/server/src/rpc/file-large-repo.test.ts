import { FILE_LIST_LIMIT } from "@ivin/contracts/file"
import { Effect } from "effect"
import { execFileSync } from "node:child_process"
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterEach, beforeEach, expect, test, vi } from "vitest"
import { git } from "./git-fixture.ts"
import { callIn } from "./test-file-repo.ts"
import { withServer } from "./test-server.ts"

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 })

const FILES = 300_000

let project: string

beforeEach(() => {
  project = realpathSync(mkdtempSync(join(tmpdir(), "ivin-large-")))
  git(project, "init", "--quiet", "-b", "main")
})

afterEach(() => rmSync(project, { recursive: true, force: true }))

test("a repository with 300k tracked files lists the first 50k, marked truncated", async () => {
  const emptyBlob = "e69de29bb2d1d6434b8b29ae775ad8c2e48c5391"
  const index = Array.from(
    { length: FILES },
    (_, i) => `100644 ${emptyBlob} 0\td${i % 100}/file-${i}.ts\n`,
  ).join("")
  execFileSync("git", ["update-index", "--add", "--index-info"], { cwd: project, input: index })
  // Skip-worktree keeps the files absent from disk from counting as deleted.
  execFileSync("git", ["update-index", "--skip-worktree", "--stdin"], {
    cwd: project,
    input: index.replace(/^\S+ \S+ 0\t/gm, ""),
  })

  const list = await callIn(project, (client, sessionId) => client["file.listFiles"]({ sessionId }))

  expect(list).toMatchObject({ _tag: "listed", truncated: true })
  expect(typeof list !== "string" && list._tag === "listed" && list.paths).toHaveLength(
    FILE_LIST_LIMIT,
  )
})

// 80k paths of about 215 bytes make over 16 MB.
test("a repository whose untracked paths exceed 16 MB lists its files and its changes without an error", async () => {
  const folder = "d".repeat(200)
  mkdirSync(join(project, folder))
  for (let i = 0; i < 80_000; i++) writeFileSync(join(project, folder, `file-${i}.ts`), "")

  const { list, changes } = await withServer((client) =>
    Effect.gen(function* () {
      const { id: sessionId } = yield* client["session.create"]({ projectPath: project })
      return {
        list: yield* client["file.listFiles"]({ sessionId }),
        changes: yield* client["file.listChanges"]({ sessionId }),
      }
    }),
  )

  expect(list).toMatchObject({ _tag: "listed", truncated: true })
  expect(list._tag === "listed" && list.paths).toHaveLength(FILE_LIST_LIMIT)
  expect(changes).toMatchObject({ kind: "listed" })
  expect(changes.kind === "listed" && changes.changes.length).toBe(FILE_LIST_LIMIT)
})

test("a merge conflict among deleted paths does not hide that the list is truncated", async () => {
  const emptyBlob = "e69de29bb2d1d6434b8b29ae775ad8c2e48c5391"
  const deleted = Array.from(
    { length: FILE_LIST_LIMIT - 2 },
    (_, i) => `100644 ${emptyBlob} 0\ta/gone-${i}.ts\n`,
  ).join("")
  const conflict = [1, 2, 3].map((stage) => `100644 ${emptyBlob} ${stage}\ta/zz-conflict.ts\n`)
  const present = Array.from(
    { length: FILE_LIST_LIMIT + 1 },
    (_, i) => `100644 ${emptyBlob} 0\tb/file-${i}.ts\n`,
  ).join("")
  execFileSync("git", ["update-index", "--add", "--index-info"], {
    cwd: project,
    input: deleted + conflict.join("") + present,
  })
  // Skip-worktree keeps the files absent from disk from counting as deleted.
  execFileSync("git", ["update-index", "--skip-worktree", "--stdin"], {
    cwd: project,
    input: present.replace(/^\S+ \S+ 0\t/gm, ""),
  })

  const list = await callIn(project, (client, sessionId) => client["file.listFiles"]({ sessionId }))

  expect(list).toMatchObject({ _tag: "listed", truncated: true })
})
