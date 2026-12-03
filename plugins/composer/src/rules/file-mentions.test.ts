import { expect, test } from "vitest"
import {
  indexMentions,
  mentionsFor,
  outsideDraftFolder,
  outsideFolderOf,
  outsideMentionsFor,
  quoted,
} from "./file-mentions.ts"

const index = indexMentions([
  "README.md",
  "package.json",
  "packages/ui/index.html",
  "packages/ui/src/component.tsx",
  "packages/harness/src/claude.ts",
  "apps/server/src/components.ts",
])

const paths = (query: string) => mentionsFor(index, query).map((mention) => mention.path)

test("nothing after @ lists the top level, folders first", () => {
  expect(mentionsFor(index, "")).toEqual([
    { path: "apps", folder: true, match: [] },
    { path: "packages", folder: true, match: [] },
    { path: "package.json", folder: false, match: [] },
    { path: "README.md", folder: false, match: [] },
  ])
})

test("letters rank the files and folders by their name, as Go to file does", () => {
  expect(paths("comp")).toEqual(["apps/server/src/components.ts", "packages/ui/src/component.tsx"])
  expect(mentionsFor(index, "pack")[0]).toEqual({
    path: "packages",
    folder: true,
    match: [0, 1, 2, 3],
  })
})

test("a folder and a slash list that folder's content, narrowed by what follows", () => {
  expect(paths("packages/")).toEqual(["packages/harness", "packages/ui"])
  expect(paths("packages/ui/")).toEqual(["packages/ui/src", "packages/ui/index.html"])
  expect(paths("packages/ui/ind")).toEqual(["packages/ui/index.html"])
})

test("a letter that only appears in the folder's own path does not match inside it", () => {
  expect(paths("packages/ui/z")).toEqual([])
})

test("a folder that does not exist lists nothing", () => {
  expect(paths("nope/")).toEqual([])
})

const parent = [
  { name: "ivin", folder: true },
  { name: "other app", folder: true },
  { name: "notes.md", folder: false },
]

test("a ../ query lists the folder above, and its letters narrow by name", () => {
  expect(outsideMentionsFor(parent, "../").map((mention) => mention.name)).toEqual([
    "ivin",
    "other app",
    "notes.md",
  ])
  expect(outsideMentionsFor(parent, "../no")).toEqual([
    { name: "notes.md", folder: false, match: [0, 1] },
  ])
  expect(outsideMentionsFor(parent, "../ivin/zz")).toEqual([])
})

test("the folder of a ../ query is what precedes its last slash; the draft's last ../ word wins", () => {
  expect(outsideFolderOf("../sib/no")).toBe("../sib/")
  expect(outsideFolderOf("../")).toBe("../")
  expect(outsideDraftFolder("read @../a/ and @../../b/c")).toBe("../../b/")
  expect(outsideDraftFolder("see @src/ and me@../x")).toBeNull()
})

test("a path with a space is quoted", () => {
  expect(quoted("/Users/me/My Stuff/file")).toBe('"/Users/me/My Stuff/file"')
  expect(quoted("/Users/me/file")).toBe("/Users/me/file")
})
