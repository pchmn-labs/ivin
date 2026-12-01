import { expect, test } from "vitest"
import { isNotTrusted, openProjectFailure, projectIconFailure } from "./failure-message.ts"

test("a folder that was not opened can be retried", () => {
  expect(openProjectFailure(new Error("boom"))).toEqual({
    text: "The folder was not opened.",
    retryable: true,
  })
})

test("a folder in no trusted project is told apart from other failures", () => {
  expect(isNotTrusted({ _tag: "ProjectNotTrusted", path: "/a" })).toBe(true)
  expect(isNotTrusted({ _tag: "ProjectNotOpen", path: "/a" })).toBe(false)
  expect(isNotTrusted(new Error("boom"))).toBe(false)
})

test("an unreadable workspace file is told apart from a folder that was not opened", () => {
  expect(
    openProjectFailure({ _tag: "WorkspaceUnreadable", path: "/a.code-workspace" }).text,
  ).toMatch(/workspace file/)
})

test("a refused image says what to do for each reason", () => {
  expect(projectIconFailure({ _tag: "ProjectIconRejected", reason: "too-large" })).toMatch(/1 MB/)
  expect(projectIconFailure({ _tag: "ProjectIconRejected", reason: "type" })).toMatch(/PNG, JPEG/)
  expect(projectIconFailure({ _tag: "ProjectIconRejected", reason: "unreadable" })).toMatch(
    /could not be read/,
  )
  expect(projectIconFailure(new Error("boom"))).toMatch(/not changed/)
})
