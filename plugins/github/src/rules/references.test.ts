import { expect, test } from "vitest"
import {
  cutStates,
  matchReferences,
  REFERENCES_LIMIT,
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
  updatedAt: "",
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
