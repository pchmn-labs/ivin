import { expect, test } from "vitest"
import {
  cutStates,
  matchReferences,
  readReferences,
  referenceLabels,
  referenceLook,
  REFERENCES_LIMIT,
  stateCount,
  type Reference,
} from "./references.ts"
import { referencePills } from "./reference-pills.ts"

const reference = (
  number: number,
  title: string,
  state: Reference["state"] = "open",
): Reference => ({
  number,
  title,
  kind: "issue",
  state,
  notPlanned: false,
  draft: false,
  updatedAt: "",
  labels: [],
})

test("digits match the start of the number, letters every word of the title", () => {
  const references = [reference(123, "Fix the sheet"), reference(45, "Sheet header filter")]
  expect(matchReferences(references, "12")).toEqual([references[0]])
  expect(matchReferences(references, "sheet")).toEqual(references)
  expect(matchReferences(references, "FILT")).toEqual([references[1]])
})

test("a state fed by a list that reached the limit counts with a plus", () => {
  const cut = cutStates([
    { kind: "issue", state: "open", count: 3 },
    { kind: "pr", state: "closed", count: REFERENCES_LIMIT },
  ])
  expect(cut).toEqual(["closed", "merged"])
  const matched = [reference(1, "a"), reference(2, "b", "closed")]
  expect(stateCount(matched, "open", cut)).toBe("1")
  expect(stateCount(matched, "closed", cut)).toBe("1+")
})

test("letters also match a label, which then comes first with the letters marked, in the forge's colour", () => {
  const labelled = {
    ...reference(7, "Retry a declined card"),
    labels: [
      { name: "bug", color: "d73a4a" },
      { name: "area: payments", color: "1d76db" },
    ],
  }
  expect(matchReferences([labelled, reference(8, "Other")], "pay")).toEqual([labelled])
  expect(referenceLabels(labelled, "pay")).toEqual([
    { name: "area: payments", color: "#1d76db", match: [6, 7, 8] },
    { name: "bug", color: "#d73a4a" },
  ])
  expect(referenceLabels(labelled, "7").map((label) => label.name)).toEqual([
    "bug",
    "area: payments",
  ])
})

test("an open pull request reads its checks, review and merge; a draft looks like one and shows only a conflict", () => {
  const output = JSON.stringify([
    {
      number: 9,
      title: "Fix the crash",
      state: "OPEN",
      isDraft: false,
      updatedAt: "2026-11-04T10:00:00Z",
      labels: [{ name: "bug", color: "d73a4a" }],
      statusCheckRollup: [
        { __typename: "CheckRun", name: "test", status: "COMPLETED", conclusion: "SUCCESS" },
        { __typename: "CheckRun", name: "lint", status: "COMPLETED", conclusion: "FAILURE" },
      ],
      reviewDecision: "REVIEW_REQUIRED",
      mergeable: "MERGEABLE",
      mergeStateStatus: "BLOCKED",
    },
    {
      number: 10,
      title: "Try a thing",
      state: "OPEN",
      isDraft: true,
      updatedAt: "2026-11-04T09:00:00Z",
      labels: [],
      statusCheckRollup: [],
      reviewDecision: "",
      mergeable: "CONFLICTING",
      mergeStateStatus: "DIRTY",
    },
  ])
  const [open, draft] = readReferences(output, "pr")
  expect(open!.labels).toEqual([{ name: "bug", color: "d73a4a" }])
  expect(referencePills(open!).map((pill) => pill.text)).toEqual([
    "1 failing · 1 passed",
    "Review required",
  ])
  expect(referenceLook(draft!)).toEqual({ name: "git-pull-request-draft", tone: "muted" })
  expect(referencePills(draft!).map((pill) => pill.text)).toEqual(["Has conflicts"])
  expect(referencePills({ ...open!, state: "merged" })).toEqual([])
})
