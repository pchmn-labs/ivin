import { expect, test } from "vitest"
import { EMPTY_SEARCH, queryOf, resultsSummary, scopeOf } from "./text-search.ts"

test("the globs are split at commas, and an empty text searches nothing", () => {
  expect(
    queryOf({ ...EMPTY_SEARCH, text: "cart", include: " src, *.ts ,", exclude: "dist" }),
  ).toEqual({
    text: "cart",
    matchCase: false,
    wholeWord: false,
    regex: false,
    include: ["src", "*.ts"],
    exclude: ["dist"],
    ignored: false,
  })
  expect(queryOf({ ...EMPTY_SEARCH, include: "src" })).toBeNull()
  expect(
    queryOf({ ...EMPTY_SEARCH, text: "cart", include: "*.{ts,tsx}, src/{a,b}/*.md" })?.include,
  ).toEqual(["*.ts", "*.tsx", "src/a/*.md", "src/b/*.md"])
})

test("the summary counts matches and files, and says when the search stopped at its limit", () => {
  expect(resultsSummary({ files: [{ path: "a.ts", lines: [] }], count: 1, limited: false })).toBe(
    "1 result in 1 file",
  )
  const files = Array.from({ length: 103 }, (_, i) => ({ path: `${i}.ts`, lines: [] }))
  expect(resultsSummary({ files, count: 500, limited: true })).toBe(
    "500 results in 103 files (limited)",
  )
})

test("the scope names the included and excluded globs", () => {
  expect(scopeOf({ ...EMPTY_SEARCH, include: "*.ts", exclude: "dist, build" })).toBe(
    "in *.ts · not dist, build",
  )
  expect(scopeOf(EMPTY_SEARCH)).toBe("")
})
