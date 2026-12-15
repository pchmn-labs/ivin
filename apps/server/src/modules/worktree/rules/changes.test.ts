import { expect, test } from "vitest"
import { parseChanges } from "./changes.ts"

const raw = (letter: string) => `:100644 100644 aaaaaaa bbbbbbb ${letter}`

test("leaves out a repository nested in the working folder, which git lists as a folder", () => {
  expect(parseChanges("", "notes.md\0.worktrees/docs-adr/\0")).toEqual([
    { path: "notes.md", previousPath: null, status: "untracked", added: null, deleted: null },
  ])
})

test("reads a modification, an addition and a deletion with their counts", () => {
  const diff = [raw("M"), "a.ts", raw("A"), "b.ts", raw("D"), "c.ts"].join("\0")
  const stats = ["1\t2\ta.ts", "5\t0\tb.ts", "0\t7\tc.ts"].join("\0")
  expect(parseChanges(`${diff}\0${stats}\0`, "")).toEqual([
    { path: "a.ts", previousPath: null, status: "modified", added: 1, deleted: 2 },
    { path: "b.ts", previousPath: null, status: "added", added: 5, deleted: 0 },
    { path: "c.ts", previousPath: null, status: "deleted", added: 0, deleted: 7 },
  ])
})

test("reads a rename with its old path, and the counts that follow it", () => {
  const diff = [raw("R100"), "old.ts", "new.ts", raw("M"), "z.ts"].join("\0")
  const stats = ["0\t0\t", "old.ts", "new.ts", "3\t1\tz.ts"].join("\0")
  expect(parseChanges(`${diff}\0${stats}\0`, "")).toEqual([
    { path: "new.ts", previousPath: "old.ts", status: "renamed", added: 0, deleted: 0 },
    { path: "z.ts", previousPath: null, status: "modified", added: 3, deleted: 1 },
  ])
})

test("counts a binary file as null", () => {
  expect(parseChanges(`${raw("M")}\0img.png\0-\t-\timg.png\0`, "")).toEqual([
    { path: "img.png", previousPath: null, status: "modified", added: null, deleted: null },
  ])
})

test("keeps spaces, tabs and newlines in a path", () => {
  const path = "my dir/a\tb\nc.ts"
  expect(parseChanges([raw("M"), path, `2\t1\t${path}`, ""].join("\0"), "")).toEqual([
    { path, previousPath: null, status: "modified", added: 2, deleted: 1 },
  ])
})

test("sorts tracked and untracked changes together by path", () => {
  expect(
    parseChanges([raw("M"), "m.ts", "1\t1\tm.ts", ""].join("\0"), "a.ts\0z.ts\0").map(
      (c) => c.path,
    ),
  ).toEqual(["a.ts", "m.ts", "z.ts"])
})
