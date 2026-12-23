import { expect, test } from "vitest"
import { externalSourceText } from "./external-source.ts"

test("the source of a plugin reads as one address, without the token of its URL", () => {
  const source = { path: "jira", ref: "main", commit: "c0ffee" }
  expect(externalSourceText({ ...source, url: "https://me:token@example.com/a@b.git" })).toBe(
    "https://example.com/a@b/jira at main",
  )
  expect(externalSourceText({ ...source, url: "git@example.com:a.git" })).toContain("git@example")
})
