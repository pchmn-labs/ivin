import { expect, test } from "vitest"
import { refusesOtherFolder } from "./folder-refusal.ts"

test("OpenCode's refusal to resume in another folder is told apart from other invalid params", () => {
  expect(refusesOtherFolder({ code: -32602, message: "session x does not belong to cwd" })).toBe(
    true,
  )
  expect(refusesOtherFolder({ code: -32602, message: "invalid params" })).toBe(false)
})
