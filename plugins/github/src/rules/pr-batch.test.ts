import { expect, test } from "vitest"
import { prBatchQuery, readPrBatch } from "./pr-batch.ts"

const PR = "https://github.com/pchmn-labs/ivin/pull/5"
const NOW = 1_000_000

test("a URL that names no pull request gives no query", () => {
  expect(prBatchQuery([PR, "https://github.com/pchmn-labs/ivin/issues/3"])).toBeNull()
})

test("a pull request reads as gh pr view's fields, checks and closed issues flattened", () => {
  const pullRequest = {
    state: "OPEN",
    closingIssuesReferences: { nodes: [{ url: "https://github.com/o/r/issues/1" }] },
    commits: {
      nodes: [
        {
          commit: {
            statusCheckRollup: {
              contexts: {
                nodes: [
                  {
                    __typename: "CheckRun",
                    name: "test",
                    status: "COMPLETED",
                    checkSuite: { workflowRun: { workflow: { name: "CI" } } },
                  },
                ],
              },
            },
          },
        },
      ],
    },
  }
  const stdout = `HTTP/2.0 200 OK\r\nX-Ratelimit-Remaining: 12\r\n\r\n${JSON.stringify({ data: { p0: { pullRequest } } })}`
  const batch = readPrBatch({ exitCode: 0, stdout, stderr: "" }, 1, NOW)
  expect(batch.pausedUntil).toBeNull()
  expect(JSON.parse(batch.views[0] as string)).toEqual({
    state: "OPEN",
    closingIssuesReferences: [{ url: "https://github.com/o/r/issues/1" }],
    statusCheckRollup: [
      { __typename: "CheckRun", name: "test", status: "COMPLETED", workflowName: "CI" },
    ],
  })
})

test("the last point spent pauses the reads until GitHub's reset", () => {
  const stdout = `HTTP/2.0 200 OK\nX-Ratelimit-Remaining: 0\nX-Ratelimit-Reset: 2000\n\n${JSON.stringify({ data: { p0: { pullRequest: { state: "OPEN" } } } })}`
  const batch = readPrBatch({ exitCode: 0, stdout, stderr: "" }, 1, NOW)
  expect(batch.pausedUntil).toBe(2_000_000)
  expect(typeof batch.views[0]).toBe("string")
})

test("a rate limit gh reports without headers pauses the reads a few minutes", () => {
  const batch = readPrBatch(
    { exitCode: 1, stdout: "", stderr: "GraphQL: API rate limit already exceeded" },
    2,
    NOW,
  )
  expect(batch.pausedUntil).toBe(NOW + 5 * 60_000)
  expect(batch.views).toEqual([
    { kind: "rate-limit", detail: "GraphQL: API rate limit already exceeded" },
    { kind: "rate-limit", detail: "GraphQL: API rate limit already exceeded" },
  ])
})

test("a JSON HTTP error without GraphQL data or errors classifies from stderr", () => {
  const unauthorized = readPrBatch(
    {
      exitCode: 1,
      stdout: `HTTP/2.0 401 Unauthorized\r\n\r\n${JSON.stringify({ message: "Bad credentials" })}`,
      stderr: "gh: Bad credentials (HTTP 401)",
    },
    1,
    NOW,
  )
  expect(unauthorized.pausedUntil).toBeNull()
  expect(unauthorized.views).toEqual([
    { kind: "not-logged-in", detail: "gh: Bad credentials (HTTP 401)" },
  ])

  const secondary = readPrBatch(
    {
      exitCode: 1,
      stdout: `HTTP/2.0 403 Forbidden\r\nX-Ratelimit-Remaining: 4900\r\n\r\n${JSON.stringify({ message: "You have exceeded a secondary rate limit." })}`,
      stderr: "gh: You have exceeded a secondary rate limit. (HTTP 403)",
    },
    1,
    NOW,
  )
  expect(secondary.pausedUntil).toBe(NOW + 5 * 60_000)
  expect(secondary.views).toEqual([
    { kind: "rate-limit", detail: "gh: You have exceeded a secondary rate limit. (HTTP 403)" },
  ])
})
