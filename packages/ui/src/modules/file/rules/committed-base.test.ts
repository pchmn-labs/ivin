import { expect, test } from "vitest"
import {
  automaticLabel,
  isLocalBase,
  pullRequestNumber,
  missingTarget,
  replacedMessage,
  shownBase,
} from "./committed-base.ts"

test("a base shows without origin's name, each one of several repositories", () => {
  expect(shownBase("origin/feat/below")).toBe("feat/below")
  expect(shownBase("main")).toBe("main")
  expect(shownBase("refs/heads/origin/below")).toBe("origin/below")
  expect(shownBase("origin/main and origin/develop")).toBe("main and develop")
  expect(isLocalBase("main")).toBe(true)
  expect(isLocalBase("origin/main")).toBe(false)
  expect(isLocalBase("main and origin/develop")).toBe(false)
})

test("the automatic base is named after the pull request it comes from, or the default branch", () => {
  expect(automaticLabel("https://github.com/acme/app/pull/642")).toBe("PR #642 target")
  expect(automaticLabel("https://gitlab.com/acme/app/-/merge_requests/9")).toBe("PR #9 target")
  expect(automaticLabel(undefined)).toBe("Default branch")
  expect(pullRequestNumber("https://github.com/acme/app")).toBeNull()
})

test("a replaced base says whose it was and what stands in", () => {
  const listed = { base: "origin/main", automatic: { base: "origin/main" } }
  expect(replacedMessage(listed, null)).toBeNull()
  expect(
    missingTarget({ ...listed, replaced: { base: "origin/below", reason: "missing" } }, null),
  ).toBe("origin/below")
  expect(
    missingTarget({ ...listed, replaced: { base: "old", reason: "missing" } }, "old"),
  ).toBeNull()
  expect(
    replacedMessage({ ...listed, replaced: { base: "origin/below", reason: "missing" } }, null),
  ).toBe("below, the pull request's target, is not in this clone. Comparing with main.")
  expect(replacedMessage({ ...listed, replaced: { base: "old", reason: "missing" } }, "old")).toBe(
    "old is not in this clone. Comparing with main.",
  )
  expect(
    replacedMessage({ ...listed, replaced: { base: "docs", reason: "unrelated" } }, "docs"),
  ).toBe("docs shares no commit with this branch. Comparing with main.")
})
