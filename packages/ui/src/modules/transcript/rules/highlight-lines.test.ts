import { expect, test } from "vitest"
import { gapBetween, lineBoxes, locateRange } from "./highlight-lines.ts"

test("a range whose offsets still hold its text keeps them", () => {
  expect(locateRange("run pnpm export now", { start: 4, end: 15, text: "pnpm export" })).toEqual({
    start: 4,
    end: 15,
  })
})

test("a range whose text moved is found again at its nearest place", () => {
  const text = "ok. ok. Decision: ok."
  expect(locateRange(text, { start: 17, end: 19, text: "ok" })).toEqual({ start: 18, end: 20 })
})

test("a range is located when its text has line breaks the drawn text lacks", () => {
  expect(locateRange("onetwo three", { start: 0, end: 6, text: "one\n\ntwo" })).toEqual({
    start: 0,
    end: 6,
  })
})

test("a range that crosses a tile keeps its place, even when its text stands alone further on", () => {
  const range = { start: 0, end: 13, text: "one \n two" }
  expect(locateRange("one Label two", range)).toEqual({ start: 0, end: 13 })
  expect(locateRange("one Label two, one \n two", range)).toEqual({ start: 0, end: 13 })
})

test("a range whose text is gone is not located", () => {
  expect(locateRange("something else", { start: 0, end: 4, text: "gone" })).toBeNull()
})

test("rects of one line merge into one box of the line's height, centred on the line", () => {
  const boxes = lineBoxes([
    { left: 10, right: 50, top: 4, bottom: 24 },
    // A code span on the same line, taller than the text.
    { left: 50, right: 90, top: 2, bottom: 26 },
    { left: 0, right: 30, top: 28, bottom: 48 },
    { left: 40, right: 40, top: 28, bottom: 48 },
  ])
  expect(boxes).toEqual([
    { left: 10, top: 5, width: 80, height: 18 },
    { left: 0, top: 29, width: 30, height: 18 },
  ])
})

test("the gap between two line boxes spans both lines' widths, and there is none when they touch", () => {
  const above = { left: 20, top: 3, width: 200, height: 18 }
  const below = { left: 0, top: 27, width: 60, height: 18 }
  expect(gapBetween(above, below)).toEqual({ left: 0, top: 21, width: 220, height: 6 })
  expect(gapBetween(above, { ...below, top: 21 })).toBeNull()
})
