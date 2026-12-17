import { expect, test } from "vitest"
import { hasGivenUp } from "./restart-limit.ts"

const MINUTE = 60_000

test("three exits are restarted, the fourth within five minutes gives up", () => {
  expect(hasGivenUp([0, 1000, 2000], 2000)).toBe(false)
  expect(hasGivenUp([0, 1000, 2000, 3000], 3000)).toBe(true)
})

test("exits older than five minutes do not count", () => {
  expect(hasGivenUp([0, 1000, 2000, 5 * MINUTE + 1], 5 * MINUTE + 1)).toBe(false)
})
