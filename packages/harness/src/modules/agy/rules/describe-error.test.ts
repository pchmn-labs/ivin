import { expect, test } from "vitest"
import { describeAgyError } from "./describe-error.ts"

test("auth errors guide the user to agy login, and other errors pass through", () => {
  expect(describeAgyError({ code: -32000, message: "Authentication required" })).toContain(
    "agy login",
  )
  expect(describeAgyError({ code: -32603, message: "User is not authenticated" })).toContain(
    "agy login",
  )
  expect(describeAgyError({ code: -32603, message: "Failed to open folder" })).toBeNull()
})
