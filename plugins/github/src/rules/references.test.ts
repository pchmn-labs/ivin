import { expect, test } from "vitest"
import {
  cutStates,
  matchReferences,
  referenceLabels,
  REFERENCES_LIMIT,
  readListing,
  repositoryReference,
  stateCount,
  type Reference,
} from "./references.ts"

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

test("several repositories list as one, newest first, each item knowing its repository", () => {
  const item = (number: number, updatedAt: string) => ({
    number,
    title: "",
    kind: "issue" as const,
    state: "open" as const,
    notPlanned: false,
    draft: false,
    updatedAt,
    labels: [],
  })
  const listing = readListing({
    repositories: [
      { name: "acme/api", items: [item(3, "2026-11-01")], cut: [] },
      { name: "acme/web", items: [item(3, "2026-11-02")], cut: ["closed"] },
      { name: "docs", error: "GitHub could not be reached." },
    ],
  })
  expect(listing).toMatchObject({
    kind: "listed",
    repositories: ["acme/api", "acme/web"],
    cut: ["closed"],
    failures: [{ name: "docs", message: "GitHub could not be reached." }],
  })
  if (listing.kind !== "listed") return
  expect(listing.items.map(repositoryReference)).toEqual(["acme/web#3", "acme/api#3"])
  expect(readListing({ repositories: [{ name: "docs", error: "x" }] }).kind).toBe("failed")
  expect(readListing({ repositories: [] }).kind).toBe("none")
})
