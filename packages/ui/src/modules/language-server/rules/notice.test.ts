import { expect, test } from "vitest"
import { noticeOf } from "./notice.ts"

const server = { _tag: "server", bundledVersion: null } as const

test("ivin's own TypeScript, and a server that gave up or did not start, are told to the user", () => {
  expect(noticeOf({ ...server, bundledVersion: "7.0.2" }, "on")).toEqual({
    kind: "bundled",
    version: "7.0.2",
  })
  expect(noticeOf({ ...server, bundledVersion: "7.0.2" }, "gave-up")).toEqual({ kind: "stopped" })
  expect(noticeOf(server, "gave-up")).toEqual({ kind: "stopped" })
  expect(noticeOf(server, "not-initialized")).toEqual({ kind: "not-initialized" })
  expect(noticeOf(server, "on")).toBeNull()
  expect(noticeOf({ _tag: "unavailable", reason: "none" }, null)).toBeNull()
  expect(noticeOf({ _tag: "unavailable", reason: "untrusted" }, null)).toBeNull()
})
