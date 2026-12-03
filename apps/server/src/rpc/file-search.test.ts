import {
  TEXT_SEARCH_LIMIT,
  type TextSearchProgress,
  type TextSearchQuery,
} from "@ivin/contracts/file"
import { Effect, Fiber, Stream } from "effect"
import { execFileSync } from "node:child_process"
import { chmodSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { delimiter, join } from "node:path"
import { afterEach, beforeEach, expect, test, vi } from "vitest"
import { git } from "./git-fixture.ts"
import { callIn, commitAll, write } from "./test-file-repo.ts"
import { withServer } from "./test-server.ts"

vi.setConfig({ testTimeout: 10_000 })

let root: string
let project: string

beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), "ivin-search-")))
  project = join(root, "project")
  mkdirSync(project)
  git(project, "init", "--quiet", "-b", "main")
})

afterEach(() => rmSync(root, { recursive: true, force: true }))

const query = (text: string, options: Partial<TextSearchQuery> = {}): TextSearchQuery => ({
  text,
  matchCase: false,
  wholeWord: false,
  regex: false,
  include: [],
  exclude: [],
  ignored: false,
  ...options,
})

const searchIn = (folder: string, search: TextSearchQuery) =>
  callIn(folder, (client, sessionId) =>
    Stream.runCollect(client["file.searchText"]({ sessionId, query: search })),
  )

// Each matching line as `path:line:text`, with its matches in brackets.
const linesOf = (progress: ReadonlyArray<TextSearchProgress> | string) =>
  typeof progress === "string"
    ? progress
    : progress.flatMap((step) =>
        step.kind === "files"
          ? step.files.flatMap((file) =>
              file.lines.map((line) => {
                let text = ""
                let at = 0
                for (const [start, end] of line.matches) {
                  text += `${line.text.slice(at, start)}[${line.text.slice(start, end)}]`
                  at = end
                }
                return `${file.path}:${line.line}:${text}${line.text.slice(at)}`
              }),
            )
          : [],
      )

const doneOf = (progress: ReadonlyArray<TextSearchProgress> | string) =>
  typeof progress === "string" ? progress : progress.at(-1)

const setUp = () => {
  write(join(project, "a.ts"), "const fooBar = 1\nfoo(foo)\nFOO\n")
  write(join(project, "src/b.ts"), "let food\nfoo.bar\n")
  write(join(project, "src/c.md"), "foo in docs\n")
  commitAll(project)
}

test("finds plain text in every line, ignoring case, with each match marked", async () => {
  setUp()
  const found = await searchIn(project, query("foo"))
  expect(linesOf(found)).toEqual([
    "a.ts:1:const [foo]Bar = 1",
    "a.ts:2:[foo]([foo])",
    "a.ts:3:[FOO]",
    "src/b.ts:1:let [foo]d",
    "src/b.ts:2:[foo].bar",
    "src/c.md:1:[foo] in docs",
  ])
  expect(doneOf(found)).toEqual({ kind: "done", limited: false })
})

test("matches the case, whole words, or a regular expression when asked", async () => {
  setUp()
  expect(linesOf(await searchIn(project, query("FOO", { matchCase: true })))).toEqual([
    "a.ts:3:[FOO]",
  ])
  expect(linesOf(await searchIn(project, query("foo", { wholeWord: true })))).toEqual([
    "a.ts:2:[foo]([foo])",
    "a.ts:3:[FOO]",
    "src/b.ts:2:[foo].bar",
    "src/c.md:1:[foo] in docs",
  ])
  expect(linesOf(await searchIn(project, query("fo+\\.b", { regex: true })))).toEqual([
    "src/b.ts:2:[foo.b]ar",
  ])
  expect(linesOf(await searchIn(project, query("foo.b")))).toEqual(["src/b.ts:2:[foo.b]ar"])
})

test("an invalid regular expression fails with git's reason", async () => {
  setUp()
  const failed = await withServer((client) =>
    Effect.gen(function* () {
      const { id } = yield* client["session.create"]({ projectPath: project })
      return yield* Stream.runCollect(
        client["file.searchText"]({ sessionId: id, query: query("foo(", { regex: true }) }),
      ).pipe(Effect.flip)
    }),
  )
  expect(failed).toMatchObject({
    _tag: "InvalidSearchPattern",
    gitMessage: expect.stringContaining("foo("),
  })
})

test("searches only the included globs, less the excluded ones", async () => {
  setUp()
  expect(linesOf(await searchIn(project, query("foo", { include: ["*.md"] })))).toEqual([
    "src/c.md:1:[foo] in docs",
  ])
  expect(linesOf(await searchIn(project, query("foo", { include: ["src"] })))).toEqual([
    "src/b.ts:1:let [foo]d",
    "src/b.ts:2:[foo].bar",
    "src/c.md:1:[foo] in docs",
  ])
  expect(
    linesOf(await searchIn(project, query("foo", { include: ["src/**"], exclude: ["*.ts"] }))),
  ).toEqual(["src/c.md:1:[foo] in docs"])
  expect(linesOf(await searchIn(project, query("foo", { exclude: ["src", "a.ts"] })))).toEqual([])
})

test("finds untracked files, leaves ignored ones out unless asked, and skips binary files", async () => {
  write(join(project, ".gitignore"), "dist/\n")
  commitAll(project)
  write(join(project, "new.ts"), "needle\n")
  write(join(project, "dist/out.js"), "needle\n")
  writeFileSync(join(project, "image.bin"), Buffer.from([0, 1, 2, ...Buffer.from("needle")]))

  expect(linesOf(await searchIn(project, query("needle")))).toEqual(["new.ts:1:[needle]"])
  expect(linesOf(await searchIn(project, query("needle", { ignored: true })))).toEqual([
    "dist/out.js:1:[needle]",
    "new.ts:1:[needle]",
  ])
})

test("stops at the limit and says so", async () => {
  write(join(project, "many.txt"), "hit hit\n".repeat(TEXT_SEARCH_LIMIT))
  write(join(project, "z-later.txt"), "hit\n")
  const found = await searchIn(project, query("hit"))
  const lines =
    typeof found === "string"
      ? []
      : found.flatMap((step) => (step.kind === "files" ? step.files : []))
  expect(
    lines.flatMap((file) => file.lines).reduce((sum, line) => sum + line.matches.length, 0),
  ).toBe(TEXT_SEARCH_LIMIT)
  expect(lines.map((file) => file.path)).toEqual(["many.txt"])
  expect(doneOf(found)).toEqual({ kind: "done", limited: true })
})

test("shows a long line from a little before its first match", async () => {
  write(join(project, "long.js"), `${"x".repeat(1000)}needle${"y".repeat(1000)}\n`)
  const found = await searchIn(project, query("needle"))
  const line =
    typeof found === "string"
      ? null
      : found.flatMap((step) => (step.kind === "files" ? step.files : []))[0]?.lines[0]
  expect(line).toMatchObject({ line: 1, offset: 960, matches: [[40, 46]] })
  expect(line?.text.length).toBe(300)
})

test("searches a folder outside a repository", async () => {
  const folder = join(root, "plain")
  write(join(folder, "notes/todo.txt"), "buy milk\n")
  expect(linesOf(await searchIn(folder, query("milk")))).toEqual(["notes/todo.txt:1:buy [milk]"])
})

test("an empty query searches nothing", async () => {
  setUp()
  expect(await searchIn(project, query(""))).toEqual([{ kind: "done", limited: false }])
})

test("a search the client stops stops git", async () => {
  setUp()
  // A git whose grep never ends, so only the client can stop it.
  const bin = mkdtempSync(join(tmpdir(), "ivin-slow-git-"))
  const realGit = execFileSync("sh", ["-c", "command -v git"], { encoding: "utf8" }).trim()
  const marker = `${Date.now() % 100_000}.7`
  writeFileSync(
    join(bin, "git"),
    `#!/bin/sh\ncase " $* " in *" grep "*) exec sleep ${marker} ;; esac\nexec '${realGit}' "$@"\n`,
  )
  chmodSync(join(bin, "git"), 0o755)
  const path = process.env["PATH"]
  process.env["PATH"] = `${bin}${delimiter}${path ?? ""}`
  const running = () => {
    try {
      return execFileSync("pgrep", ["-f", `sleep ${marker}`], { encoding: "utf8" }).trim() !== ""
    } catch {
      return false
    }
  }
  try {
    await withServer((client) =>
      Effect.gen(function* () {
        const { id } = yield* client["session.create"]({ projectPath: project })
        const search = yield* Effect.forkScoped(
          Stream.runCollect(client["file.searchText"]({ sessionId: id, query: query("foo") })),
        )
        yield* Effect.promise(() => vi.waitFor(() => expect(running()).toBe(true)))
        yield* Fiber.interrupt(search)
      }),
    )
    await vi.waitFor(() => expect(running()).toBe(false))
  } finally {
    process.env["PATH"] = path
    rmSync(bin, { recursive: true, force: true })
  }
})
