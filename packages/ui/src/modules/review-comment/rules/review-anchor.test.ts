import { describe, expect, it } from "vitest"
import type { DiffLine } from "@ivin/contracts/file"
import { anchorOf, firstChangedRow, quoteOf } from "./review-anchor.ts"

const row = (
  kind: DiffLine["kind"],
  text: string,
  oldLine: number | null,
  newLine: number | null,
) => ({ kind, text, oldLine, newLine, changed: null }) satisfies DiffLine

const rows = [
  row("context", "a", 1, 1),
  row("deleted", "b", 2, null),
  row("added", "b2", null, 2),
  row("context", "c", 3, 3),
]

describe("anchorOf", () => {
  it("finds the quoted lines where they were", () => {
    const comment = {
      quote: quoteOf(rows, { from: 1, to: 2 }),
      start: { oldLine: 2, newLine: null },
    }
    expect(anchorOf(comment, rows)).toEqual({ from: 1, to: 2 })
  })

  it("follows the lines when they moved", () => {
    const moved = [
      row("context", "z", 1, 1),
      ...rows.map((r) => ({ ...r, newLine: r.newLine === null ? null : r.newLine + 1 })),
    ]
    const comment = {
      quote: quoteOf(rows, { from: 2, to: 2 }),
      start: { oldLine: null, newLine: 2 },
    }
    expect(anchorOf(comment, moved)).toEqual({ from: 3, to: 3 })
  })

  it("is null once a quoted line changed", () => {
    const edited = rows.map((r) => (r.text === "b2" ? { ...r, text: "b3" } : r))
    const comment = {
      quote: quoteOf(rows, { from: 2, to: 2 }),
      start: { oldLine: null, newLine: 2 },
    }
    expect(anchorOf(comment, edited)).toBeNull()
  })

  it("is null when the line is the same text but no longer added", () => {
    const comment = {
      quote: [{ kind: "added" as const, text: "a" }],
      start: { oldLine: null, newLine: 1 },
    }
    expect(anchorOf(comment, rows)).toBeNull()
  })

  it("is outdated when several identical lines could be it", () => {
    const twice = [
      row("added", "x", null, 1),
      row("context", "m", 1, 2),
      row("added", "x", null, 30),
    ]
    const comment = {
      quote: [{ kind: "added" as const, text: "x" }],
      start: { oldLine: null, newLine: 29 },
    }
    expect(anchorOf(comment, twice)).toBeNull()
  })

  it("keeps a comment on its line when an identical one is elsewhere", () => {
    const twice = [
      row("added", "x", null, 1),
      row("context", "m", 1, 2),
      row("added", "x", null, 30),
    ]
    const comment = {
      quote: [{ kind: "added" as const, text: "x" }],
      start: { oldLine: null, newLine: 30 },
    }
    expect(anchorOf(comment, twice)).toEqual({ from: 2, to: 2 })
  })
})

describe("firstChangedRow", () => {
  it("is the first added or deleted row", () => {
    expect(firstChangedRow(rows)).toBe(1)
  })

  it("is the first row of a diff with only context", () => {
    expect(firstChangedRow([row("context", "a", 1, 1)])).toBe(0)
  })
})
