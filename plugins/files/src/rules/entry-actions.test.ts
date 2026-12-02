import { expect, test } from "vitest"
import type { TreeRow } from "@ivin/plugin-api/ui"
import {
  DRAFT_ROW_ID,
  folderFor,
  movedPath,
  nameProblem,
  nextRowAfter,
  outermost,
  pasteTargets,
  pastesIntoItself,
  pathsText,
  withDraftRow,
} from "./entry-actions.ts"

const rows: ReadonlyArray<TreeRow> = [
  { id: "src", name: "src", depth: 0, expanded: true },
  { id: "src/main.ts", name: "main.ts", depth: 1, expanded: null },
  { id: "README.md", name: "README.md", depth: 0, expanded: null },
]
const file = (name: string) => ({ name, kind: "file" as const, ignored: false })

test("a new entry goes in the folder right-clicked, or in the folder of the file", () => {
  expect(folderFor(rows, "src")).toBe("src")
  expect(folderFor(rows, "src/main.ts")).toBe("src")
  expect(folderFor(rows, "README.md")).toBe("")
  expect(folderFor(rows, undefined)).toBe("")
})

test("the draft row comes first in its folder, one level deeper", () => {
  expect(withDraftRow(rows, "src", "file").map((r) => [r.id, r.depth])).toEqual([
    ["src", 0],
    [DRAFT_ROW_ID, 1],
    ["src/main.ts", 1],
    ["README.md", 0],
  ])
  expect(withDraftRow(rows, "", "folder")[0]).toMatchObject({ depth: 0, expanded: false })
})

test("a name is refused when empty, holding a separator, or taken by another entry", () => {
  const siblings = [file("main.ts")]
  expect(nameProblem(" ", "src", siblings, null)).toBe("A name is required.")
  expect(nameProblem("a/b", "src", siblings, null)).toBe("A name cannot hold “/” or “\\”.")
  expect(nameProblem("main.ts", "src", siblings, null)).toBe("“main.ts” already exists in “src”.")
  expect(nameProblem("main.ts", "", siblings, null)).toBe(
    "“main.ts” already exists in the working folder.",
  )
  expect(nameProblem("main.ts", "src", siblings, "main.ts")).toBeNull()
})

test("a path inside another selected folder is left out", () => {
  expect(outermost(["src", "src/main.ts", "README.md"])).toEqual(["src", "README.md"])
})

test("paths are copied one per line, absolute from the working folder or relative", () => {
  expect(pathsText(["src/main.ts", "README.md"], "/dev/shop/")).toBe(
    "/dev/shop/src/main.ts\n/dev/shop/README.md",
  )
  expect(pathsText(["src/main.ts"], null)).toBe("src/main.ts")
})

test("a paste keeps each name, takes copy names for taken ones, and leaves a cut entry in its own folder", () => {
  const kindOf = () => "file" as const
  expect(
    pasteTargets(
      { sessionId: "s1", paths: ["src/main.ts", "README.md"], cut: false },
      "",
      [file("README.md")],
      kindOf,
    ),
  ).toEqual([
    { from: "src/main.ts", to: "main.ts" },
    { from: "README.md", to: "README copy.md" },
  ])
  expect(
    pasteTargets(
      { sessionId: "s1", paths: ["README.md"], cut: true },
      "",
      [file("README.md")],
      kindOf,
    ),
  ).toEqual([])
})

test("a folder cannot be pasted into itself or a folder it holds", () => {
  expect(pastesIntoItself(["src"], "src")).toBe(true)
  expect(pastesIntoItself(["src"], "src/lib")).toBe(true)
  expect(pastesIntoItself(["src"], "srcs")).toBe(false)
})

test("a path follows a move of itself or of a folder holding it", () => {
  expect(movedPath("src/main.ts", "src/main.ts", "src/app.ts")).toBe("src/app.ts")
  expect(movedPath("src/lib/a.ts", "src", "source")).toBe("source/lib/a.ts")
  expect(movedPath("srcs/a.ts", "src", "source")).toBeNull()
})

test("after a delete the focus goes to the next row left, else to the one before", () => {
  expect(nextRowAfter(rows, ["src"])).toBe("README.md")
  expect(nextRowAfter(rows, ["README.md"])).toBe("src/main.ts")
  expect(nextRowAfter(rows, ["src", "README.md"])).toBeNull()
})
