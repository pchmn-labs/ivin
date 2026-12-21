import { Effect } from "effect"
import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  symlinkSync,
  chmodSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterEach, beforeEach, expect, test } from "vitest"
import { callIn, write } from "./test-file-repo.ts"

let root: string
let project: string

beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), "ivin-entries-")))
  project = join(root, "project")
  mkdirSync(project)
  write(join(root, "secret/key.pem"), "key")
})

afterEach(() => rmSync(root, { recursive: true, force: true }))

const outcome = <A, E extends { readonly _tag: string; readonly reason?: string }>(
  effect: Effect.Effect<A, E>,
) =>
  effect.pipe(
    Effect.map(() => "ok"),
    Effect.catch((error) =>
      Effect.succeed(error.reason === undefined ? error._tag : `${error._tag}:${error.reason}`),
    ),
  )

test("creates an empty file and a folder, and refuses a name that is taken", async () => {
  write(join(project, "a.md"), "keep")
  mkdirSync(join(project, "src"))

  const results = await callIn(project, (client, sessionId) =>
    Effect.gen(function* () {
      return [
        yield* outcome(client["file.createFile"]({ sessionId, path: "src/new.ts" })),
        yield* outcome(client["file.createFolder"]({ sessionId, path: "src/lib" })),
        yield* outcome(client["file.createFile"]({ sessionId, path: "a.md" })),
        yield* outcome(client["file.createFolder"]({ sessionId, path: "src" })),
        yield* outcome(client["file.createFile"]({ sessionId, path: "nope/x.ts" })),
      ]
    }),
  )

  expect(results).toEqual([
    "ok",
    "ok",
    "EntryNotChanged:exists",
    "EntryNotChanged:exists",
    "EntryNotChanged:missing",
  ])
  expect(readFileSync(join(project, "src/new.ts"), "utf8")).toBe("")
  expect(lstatSync(join(project, "src/lib")).isDirectory()).toBe(true)
  expect(readFileSync(join(project, "a.md"), "utf8")).toBe("keep")
})

test("moves a file and a folder, and leaves a target that exists as it is", async () => {
  write(join(project, "a.md"), "a")
  write(join(project, "b.md"), "b")
  write(join(project, "dir/inner.md"), "inner")
  mkdirSync(join(project, "dest"))

  const results = await callIn(project, (client, sessionId) =>
    Effect.gen(function* () {
      return [
        yield* outcome(client["file.moveEntry"]({ sessionId, from: "a.md", to: "dest/a.md" })),
        yield* outcome(client["file.moveEntry"]({ sessionId, from: "dir", to: "dest/dir" })),
        yield* outcome(client["file.moveEntry"]({ sessionId, from: "b.md", to: "dest" })),
        yield* outcome(client["file.moveEntry"]({ sessionId, from: "gone.md", to: "x.md" })),
        yield* outcome(client["file.moveEntry"]({ sessionId, from: "dest", to: "dest/dir/in" })),
        yield* outcome(client["file.moveEntry"]({ sessionId, from: "b.md", to: "missing/b.md" })),
      ]
    }),
  )

  expect(results).toEqual([
    "ok",
    "ok",
    "EntryNotChanged:exists",
    "EntryNotChanged:missing",
    "EntryNotChanged:into_itself",
    "EntryNotChanged:missing",
  ])
  expect(readFileSync(join(project, "dest/a.md"), "utf8")).toBe("a")
  expect(readFileSync(join(project, "dest/dir/inner.md"), "utf8")).toBe("inner")
  expect(readdirSync(project).sort()).toEqual(["b.md", "dest"])
})

test("a rename that changes only the case of the name goes through, on any disk", async () => {
  write(join(project, "readme.md"), "r")

  const result = await callIn(project, (client, sessionId) =>
    outcome(client["file.moveEntry"]({ sessionId, from: "readme.md", to: "README.md" })),
  )

  expect(result).toBe("ok")
  expect(readdirSync(project)).toEqual(["README.md"])
})

test("copies a file and a folder with what is in it, and refuses a target that exists", async () => {
  write(join(project, "a.md"), "a")
  write(join(project, "dir/sub/inner.md"), "inner")

  const results = await callIn(project, (client, sessionId) =>
    Effect.gen(function* () {
      return [
        yield* outcome(client["file.copyEntry"]({ sessionId, from: "a.md", to: "a copy.md" })),
        yield* outcome(client["file.copyEntry"]({ sessionId, from: "dir", to: "dir copy" })),
        yield* outcome(client["file.copyEntry"]({ sessionId, from: "a.md", to: "a copy.md" })),
        yield* outcome(client["file.copyEntry"]({ sessionId, from: "dir", to: "dir/sub/dir" })),
      ]
    }),
  )

  expect(results).toEqual(["ok", "ok", "EntryNotChanged:exists", "EntryNotChanged:into_itself"])
  expect(readFileSync(join(project, "a.md"), "utf8")).toBe("a")
  expect(readFileSync(join(project, "a copy.md"), "utf8")).toBe("a")
  expect(readFileSync(join(project, "dir copy/sub/inner.md"), "utf8")).toBe("inner")
})

test("a symlink is moved and copied as itself, never as its target", async () => {
  symlinkSync(join(root, "secret/key.pem"), join(project, "link.pem"))

  await callIn(project, (client, sessionId) =>
    Effect.gen(function* () {
      yield* client["file.copyEntry"]({ sessionId, from: "link.pem", to: "copy.pem" })
      yield* client["file.moveEntry"]({ sessionId, from: "link.pem", to: "moved.pem" })
    }),
  )

  expect(lstatSync(join(project, "copy.pem")).isSymbolicLink()).toBe(true)
  expect(lstatSync(join(project, "moved.pem")).isSymbolicLink()).toBe(true)
  expect(readFileSync(join(root, "secret/key.pem"), "utf8")).toBe("key")
})

test("refuses a path that leaves the working folder, through .., an absolute path or a symlink", async () => {
  write(join(project, "a.md"), "a")
  symlinkSync(join(root, "secret"), join(project, "escape"))
  const outside = ["../secret/x", "/etc/x", "escape/x", "a/../../secret/x"]

  const results = await callIn(project, (client, sessionId) =>
    Effect.gen(function* () {
      const found: string[] = []
      for (const path of outside) {
        found.push(
          yield* outcome(client["file.createFile"]({ sessionId, path })),
          yield* outcome(client["file.createFolder"]({ sessionId, path: `${path}-dir` })),
          yield* outcome(client["file.moveEntry"]({ sessionId, from: "a.md", to: path })),
          yield* outcome(client["file.copyEntry"]({ sessionId, from: "a.md", to: path })),
          yield* outcome(client["file.moveEntry"]({ sessionId, from: path, to: "b.md" })),
          yield* outcome(client["file.copyEntry"]({ sessionId, from: path, to: "b.md" })),
        )
      }
      found.push(yield* outcome(client["file.moveEntry"]({ sessionId, from: "", to: "b.md" })))
      return found
    }),
  )

  expect(results).toEqual(Array(outside.length * 6 + 1).fill("PathOutsideWorkingFolder"))
  expect(readdirSync(join(root, "secret"))).toEqual(["key.pem"])
  expect(existsSync(join(project, "b.md"))).toBe(false)
  expect(readFileSync(join(project, "a.md"), "utf8")).toBe("a")
})

test("a folder that cannot be written is reported as unwritable", async () => {
  mkdirSync(join(project, "locked"))
  chmodSync(join(project, "locked"), 0o555)

  const result = await callIn(project, (client, sessionId) =>
    outcome(client["file.createFile"]({ sessionId, path: "locked/a.md" })),
  )
  chmodSync(join(project, "locked"), 0o755)

  expect(result).toBe("EntryNotChanged:unwritable")
})

test("refuses to write, create, move or copy into a .git entry at any depth, but not to read one", async () => {
  write(join(project, ".git/config"), "[core]")
  mkdirSync(join(project, ".git/hooks"))
  write(join(project, "pkg/.git"), "gitdir: ../elsewhere")
  write(join(project, "a.md"), "keep")

  const results = await callIn(project, (client, sessionId) =>
    Effect.gen(function* () {
      return [
        yield* outcome(
          client["file.writeFile"]({
            sessionId,
            path: ".git/hooks/pre-commit",
            text: "x",
            expectedVersion: null,
          }),
        ),
        yield* outcome(
          client["file.writeFile"]({
            sessionId,
            path: "pkg/.git",
            text: "x",
            expectedVersion: null,
          }),
        ),
        yield* outcome(client["file.createFile"]({ sessionId, path: ".git/hooks/post-commit" })),
        yield* outcome(client["file.moveEntry"]({ sessionId, from: "a.md", to: ".git/a.md" })),
        yield* outcome(client["file.moveEntry"]({ sessionId, from: "pkg/.git", to: "moved" })),
        yield* outcome(client["file.copyEntry"]({ sessionId, from: "a.md", to: "pkg/.git/a.md" })),
        yield* outcome(client["file.copyEntry"]({ sessionId, from: ".git/config", to: "config" })),
      ]
    }),
  )

  expect(results).toEqual([
    "FileNotWritten:unwritable",
    "FileNotWritten:unwritable",
    ...Array(5).fill("EntryNotChanged:unwritable"),
  ])
  expect(readFileSync(join(project, "pkg/.git"), "utf8")).toBe("gitdir: ../elsewhere")
  expect(readdirSync(join(project, ".git/hooks"))).toEqual([])
})
