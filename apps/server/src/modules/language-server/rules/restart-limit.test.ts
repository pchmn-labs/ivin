import { expect, test } from "vitest"
import { hasGivenUp } from "./restart-limit.ts"

test("three exits within five minutes give up, and an older one no longer counts", () => {
  expect(hasGivenUp([0, 1000, 2000], 3000)).toBe(true)
  expect(hasGivenUp([0, 1000], 3000)).toBe(false)
  expect(hasGivenUp([0, 1000, 2000], 5 * 60_000 + 1)).toBe(false)
})
