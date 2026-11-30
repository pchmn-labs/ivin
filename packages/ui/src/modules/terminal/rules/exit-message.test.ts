import { expect, test } from "vitest"
import { exitMessage, matchesText } from "./exit-message.ts"

test("the exit row names the code only when it is not zero", () => {
  expect(exitMessage({ _tag: "running" })).toBeNull()
  expect(exitMessage({ _tag: "exited", code: 0 })).not.toMatch(/code/)
  expect(exitMessage({ _tag: "exited", code: null })).not.toMatch(/code/)
  expect(exitMessage({ _tag: "exited", code: 2 })).toMatch(/code 2/)
})

test("the find count says which match is current, or that there is none", () => {
  expect(matchesText("", null)).toBe("")
  expect(matchesText("x", { index: -1, count: 0 })).toBe("No results")
  expect(matchesText("x", { index: 1, count: 4 })).toBe("2 of 4")
})
