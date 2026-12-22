import { expect, test } from "vitest"
import {
  dropIndex,
  itemKeys,
  matchingItem,
  movedItem,
  newItem,
  pendingAfter,
  pendingList,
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

const text = (...patterns: ReadonlyArray<string>) =>
  JSON.stringify(patterns.map((pattern) => ({ pattern })))
const saving =
  (...patterns: ReadonlyArray<string>) =>
  (over: string) =>
    pendingList(
      patterns.map((pattern) => ({ pattern })),
      over,
    )

test("a saved list stays while the file reports an earlier one, and goes once the file holds it", () => {
  const pending = saving("a", "b")(text("a"))
  const earlier = pendingAfter(pending, text(), true)
  expect(earlier?.items).toEqual(pending.items)
  expect(pendingAfter(earlier, text("a", "b"), true)).toBeNull()
})

test("a move undone before the first one lands stays until the file holds the last list again", () => {
  const pending = saving("a", "b")(text("a", "b"))
  expect(pendingAfter(pending, text("a", "b"), true)).toBe(pending)
  const moved = pendingAfter(pending, text("b", "a"), true)
  expect(moved?.items).toEqual(pending.items)
  expect(pendingAfter(moved, text("a", "b"), true)).toBeNull()
  expect(pendingAfter(pending, text("a", "b"), false)).toBeNull()
})

test("once the write ended, a later change of the file replaces the saved list", () => {
  const settled = pendingAfter(saving("a", "b")(text("a")), text("a"), false)
  expect(settled).not.toBeNull()
  expect(pendingAfter(settled, text("a"), false)).toBe(settled)
  expect(pendingAfter(settled, text("c"), false)).toBeNull()
})

test("the file's echo of a list saved just before the last one does not replace the last one", () => {
  const first = saving("b")(text("a", "b"))
  const last = pendingList([], text("a", "b"), first)
  const settled = pendingAfter(last, text("a", "b"), false)
  const echoed = pendingAfter(settled, text("b"), false)
  expect(echoed?.items).toEqual([])
  expect(pendingAfter(echoed, text(), false)).toBeNull()
  expect(pendingAfter(echoed, text("c"), false)).toBeNull()
})
