import { expect, test } from "vitest"
import { noticeOf } from "./notice.ts"

test("only a repository without a tsgo, and a server that gave up or did not start, are told to the user", () => {
  expect(noticeOf({ _tag: "unavailable", reason: "needs-typescript-7" }, null)).toBe(
    "needs-typescript-7",
  )
  expect(noticeOf({ _tag: "server" }, "gave-up")).toBe("stopped")
  expect(noticeOf({ _tag: "server" }, "not-initialized")).toBe("not-initialized")
  expect(noticeOf({ _tag: "server" }, "on")).toBeNull()
  expect(noticeOf({ _tag: "unavailable", reason: "none" }, null)).toBeNull()
  expect(noticeOf({ _tag: "unavailable", reason: "untrusted" }, null)).toBeNull()
})
