import { expect, test } from "vitest"
import { referencePills } from "./reference-pills.ts"
import {
  batches,
  prStatusQuery,
  readPrStatuses,
  statusesByKey,
  withStatuses,
} from "./reference-statuses.ts"
import { readReferences, referenceLook } from "./references.ts"

const run = (name: string, conclusion: string, startedAt: string, workflow = "CI") => ({
  __typename: "CheckRun",
  name,
  status: "COMPLETED",
  conclusion,
  startedAt,
  checkSuite: { workflowRun: { workflow: { name: workflow } } },
})

const pr = (number: number, fields: Record<string, unknown>, contexts: unknown[] = []) => ({
  number,
  reviewDecision: null,
  mergeable: "MERGEABLE",
  mergeStateStatus: "CLEAN",
  commits: { nodes: [{ commit: { statusCheckRollup: { contexts: { nodes: contexts } } } }] },
  ...fields,
})

test("an open pull request gets its checks, review and merge; a draft shows only a conflict", () => {
  const list = readReferences(
    JSON.stringify([
      {
        number: 9,
        title: "Fix the crash",
        state: "OPEN",
        isDraft: false,
        updatedAt: "",
        labels: [],
      },
      { number: 10, title: "Try a thing", state: "OPEN", isDraft: true, updatedAt: "", labels: [] },
      { number: 8, title: "Old", state: "MERGED", isDraft: false, updatedAt: "", labels: [] },
    ]),
    "pr",
  )
  const statuses = readPrStatuses(
    JSON.stringify({
      data: {
        repository: {
          p9: pr(9, { reviewDecision: "REVIEW_REQUIRED", mergeStateStatus: "BLOCKED" }, [
            run("test", "SUCCESS", "2026-11-04T10:00:00Z"),
            run("lint", "FAILURE", "2026-11-04T10:00:00Z"),
            { __typename: "StatusContext", state: "SUCCESS" },
          ]),
          p10: pr(10, { mergeable: "CONFLICTING", mergeStateStatus: "DIRTY" }),
          p8: pr(8, {}),
        },
      },
    }),
  )
  const [open, draft, merged] = withStatuses(
    list.map((reference) => ({ ...reference, repository: "acme/web" })),
    statusesByKey({
      statuses: statuses.map((status) => ({ repository: "acme/web", ...status })),
    }),
  )
  expect(referencePills(open!).map((pill) => pill.text)).toEqual([
    "1 failing · 2 passed",
    "Review required",
  ])
  expect(referenceLook(draft!)).toEqual({ name: "git-pull-request-draft", tone: "muted" })
  expect(referencePills(draft!).map((pill) => pill.text)).toEqual(["Has conflicts"])
  expect(merged!.status).toBeUndefined()
})

test("a check run again keeps only its latest run, as the session card counts it", () => {
  const [status] = readPrStatuses(
    JSON.stringify({
      data: {
        repository: {
          p9: pr(9, {}, [
            run("test", "FAILURE", "2026-11-04T10:00:00Z"),
            run("test", "SUCCESS", "2026-11-04T11:00:00Z"),
            run("test", "SUCCESS", "2026-11-04T10:00:00Z", "Deploy"),
          ]),
        },
      },
    }),
  )
  expect(status!.status).toMatchObject({
    checks: "passing",
    checkCounts: { passed: 2, failed: 0, pending: 0 },
  })
})

test("the numbers are asked in batches, each by name", () => {
  expect(batches([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]])
  expect(prStatusQuery([7, 9])).toContain("p7: pullRequest(number: 7)")
  expect(prStatusQuery([7, 9])).toContain("p9: pullRequest(number: 9)")
  expect(readPrStatuses("not json")).toEqual([])
})
