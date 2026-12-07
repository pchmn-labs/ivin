import { expect, test } from "vitest"
import { isPageCovered } from "./page-overlap.ts"

const page = { left: 400, top: 100, right: 1000, bottom: 700 }

test("a menu or dialog over part of the page covers it", () => {
  expect(isPageCovered(page, [{ left: 900, top: 650, right: 1100, bottom: 800 }])).toBe(true)
  expect(isPageCovered(page, [{ left: 0, top: 0, right: 1400, bottom: 900 }])).toBe(true)
})

test("an overlay beside the page, touching its edge, or with no area leaves it shown", () => {
  expect(isPageCovered(page, [{ left: 0, top: 0, right: 400, bottom: 900 }])).toBe(false)
  expect(isPageCovered(page, [{ left: 500, top: 40, right: 600, bottom: 100 }])).toBe(false)
  expect(isPageCovered(page, [{ left: 500, top: 200, right: 500, bottom: 300 }])).toBe(false)
  expect(isPageCovered(page, [])).toBe(false)
})

test("a page with no area is never covered", () => {
  expect(isPageCovered({ left: 0, top: 0, right: 0, bottom: 0 }, [page])).toBe(false)
})
