import { expect, test } from "vitest"
import { issuesNamedIn } from "./body-issues.ts"

const REPO = "pchmn-labs/ivin"

test("a description names issues by number and by link of its own repository", () => {
  const named = issuesNamedIn(
    "Refs #4, part of https://github.com/pchmn-labs/ivin/issues/9 and #4 again",
    REPO,
  )
  expect(named).toEqual({ urls: ["https://github.com/pchmn-labs/ivin/issues/9"], numbers: [4] })
})

test("links to another repository, to pull requests and to a number's own link are not read as numbers", () => {
  const named = issuesNamedIn(
    "See https://github.com/other/repo/issues/3 and https://github.com/pchmn-labs/ivin/pull/6",
    REPO,
  )
  expect(named).toEqual({ urls: [], numbers: [] })
})

test("comments and code are not read", () => {
  const body = "<!-- Closes #1 -->\n```\n#2\n```\nrun `#3`\nreal #4"
  expect(issuesNamedIn(body, REPO).numbers).toEqual([4])
})

test("at most ten numbers are read", () => {
  const body = Array.from({ length: 15 }, (_, i) => `#${i + 1}`).join(" ")
  expect(issuesNamedIn(body, REPO).numbers).toHaveLength(10)
})
