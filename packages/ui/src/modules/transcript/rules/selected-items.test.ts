import { expect, test } from "vitest"
import { inTranscriptOrder, keepParts, selectedText } from "./selected-items.ts"

test("a part whose row was unmounted is kept, and one still drawn but no longer covered is dropped", () => {
  const kept = [
    { id: "a", text: "first" },
    { id: "b", text: "second" },
  ]
  const covered = [{ id: "c", text: "third" }]
  expect(keepParts(kept, covered, new Set(["b", "c"]))).toEqual([
    { id: "a", text: "first" },
    { id: "c", text: "third" },
  ])
})

test("parts follow the transcript's order, whatever order they were kept in", () => {
  const parts = [
    { id: "c", text: "third" },
    { id: "a", text: "first" },
  ]
  expect(inTranscriptOrder(parts, ["a", "b", "c"]).map((part) => part.id)).toEqual(["a", "c"])
})

test("the text is the browser's while every row is drawn, and the parts' once one is not", () => {
  const parts = [
    { id: "a", text: "first" },
    { id: "b", text: "second" },
  ]
  expect(selectedText(parts, new Set(["a", "b"]), "first\n\nsecond line")).toBe(
    "first\n\nsecond line",
  )
  expect(selectedText(parts, new Set(["b"]), "second")).toBe("first\n\nsecond")
})
