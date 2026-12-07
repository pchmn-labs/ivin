import { expect, test } from "vitest"
import { pageFailureMessage } from "./page-failure.ts"

test("a failed load says what failed in words, naming the site", () => {
  expect(pageFailureMessage("ERR_NAME_NOT_RESOLVED", "https://githb.com/x")).toBe(
    "Could not find githb.com. Check the address, or your connection.",
  )
  expect(pageFailureMessage("ERR_CONNECTION_REFUSED", "http://localhost:5173/")).toBe(
    "localhost:5173 refused the connection. Check that its server is running, then retry.",
  )
  expect(pageFailureMessage("ERR_SOMETHING_NEW", "https://example.com")).toBe(
    "Could not load example.com. Retry, or open it in the default browser.",
  )
})
