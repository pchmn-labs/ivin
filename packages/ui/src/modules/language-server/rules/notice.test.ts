import { expect, test } from "vitest"
import { noticeOf } from "./notice.ts"

test("only a repository without a tsgo, and a server that gave up, are told to the user", () => {
  expect(noticeOf({ _tag: "unavailable", reason: "needs-typescript-7" }, false)).toBe(
    "needs-typescript-7",
  )
  expect(noticeOf({ _tag: "server" }, true)).toBe("stopped")
  expect(noticeOf({ _tag: "server" }, false)).toBeNull()
  expect(noticeOf({ _tag: "unavailable", reason: "none" }, false)).toBeNull()
  expect(noticeOf({ _tag: "unavailable", reason: "untrusted" }, false)).toBeNull()
})
