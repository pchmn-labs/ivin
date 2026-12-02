import { expect, test } from "vitest"
import { entryNameProblem, freeCopyName, pasteName } from "./file-name.ts"

test("refuses an empty name, a dot name and a name holding a separator", () => {
  expect(["", "  ", ".", ".."].map(entryNameProblem)).toEqual(Array(4).fill("empty"))
  expect(["a/b", "a\\b", "a\0b"].map(entryNameProblem)).toEqual(Array(3).fill("separator"))
  expect(["a.ts", ".env", "a b", "..a"].map(entryNameProblem)).toEqual(Array(4).fill(null))
})

test("a copy's name goes before the extension and counts from the second", () => {
  expect(freeCopyName("a.ts", "file", new Set(["a.ts"]))).toBe("a copy.ts")
  expect(freeCopyName("a.ts", "file", new Set(["a.ts", "a copy.ts"]))).toBe("a copy 2.ts")
  expect(freeCopyName("a.ts", "file", new Set(["a.ts", "a copy.ts", "a copy 3.ts"]))).toBe(
    "a copy 2.ts",
  )
})

test("a folder, a dotfile and a name with no extension take the suffix at the end", () => {
  expect(freeCopyName("v1.2", "folder", new Set())).toBe("v1.2 copy")
  expect(freeCopyName(".env", "file", new Set())).toBe(".env copy")
  expect(freeCopyName("Makefile", "file", new Set(["Makefile copy"]))).toBe("Makefile copy 2")
  expect(freeCopyName("a.tar.gz", "file", new Set())).toBe("a.tar copy.gz")
})

test("a paste keeps its name unless the folder holds it", () => {
  expect(pasteName("a.ts", "file", new Set(["b.ts"]))).toBe("a.ts")
  expect(pasteName("a.ts", "file", new Set(["a.ts"]))).toBe("a copy.ts")
})
