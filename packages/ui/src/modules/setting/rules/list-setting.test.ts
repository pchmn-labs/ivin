import { expect, test } from "vitest"
import {
  dropIndex,
  itemKeys,
  matchingItem,
  movedItem,
  newItem,
  regexProblem,
} from "./list-setting.ts"

test("an invalid regex is named, a valid or empty one is not", () => {
  expect(regexProblem("(")).toBe("Not a valid regex: unterminated group.")
  expect(regexProblem("^https://(www\\.)?figma\\.com/")).toBeNull()
  expect(regexProblem("")).toBeNull()
})

test("the first item whose pattern matches is the one that applies, skipping empty and invalid ones", () => {
  const items = [
    { pattern: "(", openIn: "ivin" },
    { pattern: "", openIn: "ivin" },
    { pattern: "figma", openIn: "Default browser" },
    { pattern: "figma\\.com", openIn: "ivin" },
  ]
  expect(matchingItem(items, "pattern", "https://www.figma.com/file/1")).toBe(2)
  expect(matchingItem(items, "pattern", "https://github.com")).toBe(-1)
})

test("a dragged item lands before or after its target, and a moved one swaps with its neighbour", () => {
  const items = ["a", "b", "c", "d"]
  expect(movedItem(items, 0, dropIndex(0, 2, true))).toEqual(["b", "c", "a", "d"])
  expect(movedItem(items, 3, dropIndex(3, 1, false))).toEqual(["a", "d", "b", "c"])
  expect(movedItem(items, 1, 0)).toEqual(["b", "a", "c", "d"])
  expect(movedItem(items, 0, -1)).toBe(items)
})

test("equal items get keys of their own", () => {
  const item = { pattern: "a", openIn: "ivin" }
  const [first, second] = itemKeys([item, item])
  expect(first).not.toBe(second)
})

test("a new item takes each field's first value, or an empty one", () => {
  expect(
    newItem([
      { key: "pattern", type: "string", title: "Pattern" },
      { key: "openIn", type: "string", title: "Open in", values: ["ivin", "Default browser"] },
      { key: "on", type: "boolean", title: "On" },
    ]),
  ).toEqual({ pattern: "", openIn: "ivin", on: false })
})
