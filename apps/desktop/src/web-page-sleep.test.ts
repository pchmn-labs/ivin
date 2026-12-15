import { expect, test } from "vitest"
import { maxLoadedPagesFrom, pagesToSleep } from "./web-page-sleep.ts"

const page = (key: string, shownAt: number, visible = false) => ({ key, visible, shownAt })

test("nothing sleeps while the pages fit under the cap", () => {
  expect(pagesToSleep([page("a", 1), page("b", 2)], 2, null)).toEqual([])
})

test("the hidden page shown least recently sleeps first", () => {
  expect(
    pagesToSleep([page("a", 3), page("b", 1), page("c", 2), page("d", 4, true)], 3, null),
  ).toEqual(["b"])
  expect(
    pagesToSleep([page("a", 3), page("b", 1), page("c", 2), page("d", 4, true)], 2, null),
  ).toEqual(["b", "c"])
})

test("a visible page and the page being opened never sleep", () => {
  expect(pagesToSleep([page("a", 1, true), page("b", 2)], 1, "b")).toEqual([])
  expect(pagesToSleep([page("a", 1), page("b", 2), page("c", 3)], 1, "a")).toEqual(["b", "c"])
})

test("the cap comes from the file, else the default", () => {
  expect(maxLoadedPagesFrom('{ "webPages": { "maxLoaded": 3 } }')).toBe(3)
  expect(maxLoadedPagesFrom(null)).toBe(8)
  expect(maxLoadedPagesFrom("{ nope")).toBe(8)
  expect(maxLoadedPagesFrom('{ "webPages": { "maxLoaded": 0 } }')).toBe(8)
  expect(maxLoadedPagesFrom('{ "webPages": { "maxLoaded": "3" } }')).toBe(8)
})
