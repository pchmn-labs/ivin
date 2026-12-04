import { expect, test } from "vitest"
import { completionBoost, importEdits, isAutoImport, isTriggerCharacter } from "./completion.ts"

test("a trigger character the server lists asks, except the space", () => {
  expect(isTriggerCharacter(".", [".", " "])).toBe(true)
  expect(isTriggerCharacter(" ", [".", " "])).toBe(false)
  expect(isTriggerCharacter("(", undefined)).toBe(false)
})

test("locals come before globals, and globals before auto-imports", () => {
  expect(completionBoost("11")).toBeGreaterThan(completionBoost("15"))
  expect(completionBoost("15x")).toBeGreaterThan(completionBoost("16"))
  expect(isAutoImport("16")).toBe(true)
  expect(isAutoImport("11")).toBe(false)
})

test("an import above the word is kept, an edit that reaches the word is dropped", () => {
  const offsetOf = ({ line, character }: { line: number; character: number }) =>
    line * 100 + character
  const edit = (line: number, newText: string) => ({
    range: { start: { line, character: 0 }, end: { line, character: 0 } },
    newText,
  })
  expect(importEdits([edit(0, 'import { a } from "./a"\n'), edit(3, "x")], offsetOf, 250)).toEqual([
    { from: 0, to: 0, insert: 'import { a } from "./a"\n' },
  ])
})
