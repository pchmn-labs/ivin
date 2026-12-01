import { expect, test } from "vitest"
import { ghState, matchReferences, type Reference } from "./references.ts"

const reference = (number: number, title: string): Reference => ({
  number,
  title,
  kind: "issue",
  state: "open",
  updatedAt: "",
})

test("each kind is listed with the one gh state that holds the asked states", () => {
  expect(ghState("issue", ["merged"])).toBeNull()
  expect(ghState("pr", ["merged"])).toBe("closed")
  expect(ghState("issue", ["open", "closed"])).toBe("all")
  expect(ghState("pr", ["open"])).toBe("open")
})

test("digits match the start of the number, letters every word of the title", () => {
  const references = [reference(123, "Fix the sheet"), reference(45, "Sheet header filter")]
  expect(matchReferences(references, "12")).toEqual([references[0]])
  expect(matchReferences(references, "sheet")).toEqual(references)
  expect(matchReferences(references, "FILT")).toEqual([references[1]])
})
