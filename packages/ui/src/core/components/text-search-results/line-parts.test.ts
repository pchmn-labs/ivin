import { expect, test } from "vitest"
import { lineParts } from "./line-parts.ts"

test("a match that spans two tokens keeps each token's colour", () => {
  const parts = lineParts(
    "const total = 1",
    [
      { from: 0, to: 5, className: "keyword" },
      { from: 14, to: 15, className: "number" },
    ],
    [[3, 10]],
  )
  expect(parts).toEqual([
    { text: "con", className: "keyword", match: false },
    { text: "st", className: "keyword", match: true },
    { text: " tota", className: null, match: true },
    { text: "l = ", className: null, match: false },
    { text: "1", className: "number", match: false },
  ])
})
