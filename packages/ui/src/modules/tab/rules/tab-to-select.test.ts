import { expect, test } from "vitest"
import { tabToSelect } from "./tab-to-select.ts"

test("next and previous go round the row", () => {
  expect(tabToSelect(3, 2, { by: 1 })).toBe(0)
  expect(tabToSelect(3, 0, { by: -1 })).toBe(2)
  expect(tabToSelect(3, 1, { by: 1 })).toBe(2)
})

test("next and previous do nothing with a single tab", () => {
  expect(tabToSelect(1, 0, { by: 1 })).toBeNull()
  expect(tabToSelect(1, 0, { by: -1 })).toBeNull()
})

test("with no tab selected, next takes the first and previous the last", () => {
  expect(tabToSelect(3, -1, { by: 1 })).toBe(0)
  expect(tabToSelect(3, -1, { by: -1 })).toBe(2)
})

test("going to a tab past the last one does nothing", () => {
  expect(tabToSelect(3, 0, { at: 1 })).toBe(1)
  expect(tabToSelect(3, 0, { at: 3 })).toBeNull()
})

test("the last tab is the last one, whatever the count", () => {
  expect(tabToSelect(5, 0, "last")).toBe(4)
  expect(tabToSelect(5, 4, "last")).toBeNull()
  expect(tabToSelect(0, -1, "last")).toBeNull()
})
