import { expect, test } from "vitest"
import { exitMessage, matchesText } from "./exit-message.ts"

test("the exit row names the code only when it is not zero", () => {
  expect(exitMessage({ _tag: "running" })).toBeNull()
  expect(exitMessage({ _tag: "exited", code: 0 })).toBe("The shell exited.")
  expect(exitMessage({ _tag: "exited", code: null })).toBe("The shell exited.")
  expect(exitMessage({ _tag: "exited", code: 2 })).toBe("The shell exited with code 2.")
  expect(exitMessage({ _tag: "failed", message: "no such file" })).toBe(
    "The shell could not start: no such file",
  )
})

test("the find count says which match is current, or that there is none", () => {
  expect(matchesText("", null)).toBe("")
  expect(matchesText("x", { index: -1, count: 0 })).toBe("No results")
  expect(matchesText("x", { index: 1, count: 4 })).toBe("2 of 4")
})
