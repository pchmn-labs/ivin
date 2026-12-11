import { expect, test } from "vitest"
import { lineBoxes, locateRange } from "./highlight-lines.ts"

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
