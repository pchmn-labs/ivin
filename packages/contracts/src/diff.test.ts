import { expect, test } from "vitest"
import { changedParts } from "./diff.ts"

test("pairs removed lines with the added lines after them, whichever name a removal has", () => {
  expect(
    changedParts([
      { kind: "context", text: "a" },
      { kind: "removed", text: "hint: x" },
      { kind: "added", text: "description: x" },
      { kind: "added", text: "extra" },
    ]),
  ).toEqual([null, [0, 4], [0, 11], null])
})
