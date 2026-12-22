import { expect, test } from "vitest"
import { clampOffset, shifts, targetIndex } from "./slots.ts"

const spans = [
  { start: 0, size: 100 },
  { start: 104, size: 60 },
  { start: 168, size: 100 },
]

test("the dragged item stays between the list's ends", () => {
  expect(clampOffset(spans, 1, -500)).toBe(-104)
  expect(clampOffset(spans, 1, 500)).toBe(104)
  expect(clampOffset(spans, 1, 20)).toBe(20)
})

test("a wide item takes the place of a narrow one at either end of the list", () => {
  const wideFirst = [
    { start: 0, size: 180 },
    { start: 184, size: 80 },
  ]
  expect(targetIndex(wideFirst, 0, clampOffset(wideFirst, 0, 500))).toBe(1)
  const wideLast = [
    { start: 0, size: 80 },
    { start: 84, size: 180 },
  ]
  expect(targetIndex(wideLast, 1, clampOffset(wideLast, 1, -500))).toBe(0)
})

test("the dragged item takes the place of each item whose middle its leading edge passed", () => {
  expect(targetIndex(spans, 1, 0)).toBe(1)
  expect(targetIndex(spans, 1, -60)).toBe(0)
  expect(targetIndex(spans, 1, 50)).toBe(1)
  expect(targetIndex(spans, 1, -50)).toBe(1)
  expect(targetIndex(spans, 1, 60)).toBe(2)
  expect(targetIndex(spans, 0, clampOffset(spans, 0, 500))).toBe(2)
  expect(targetIndex(spans, 2, clampOffset(spans, 2, -500))).toBe(0)
})

test("the items between its old and new place move by its size and the gap", () => {
  expect(shifts(spans, 0, 2)).toEqual([168, -104, -104])
  expect(shifts(spans, 2, 0)).toEqual([104, 104, -168])
  expect(shifts(spans, 1, 1)).toEqual([0, 0, 0])
  expect(shifts([{ start: 0, size: 10 }], 0, 0)).toEqual([0])
})
