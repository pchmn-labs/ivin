import { describe, expect, it } from "vitest"
import type { DiffLine } from "@ivin/contracts/file"
import { reviewMessage, type ReviewDraft } from "./review-message.ts"

const rows: DiffLine[] = [
  { kind: "deleted", text: "old()", oldLine: 4, newLine: null, changed: null },
  { kind: "added", text: "new()", oldLine: null, newLine: 4, changed: null },
]

const draft = (over: Partial<ReviewDraft>): ReviewDraft => ({
  path: "src/a.ts",
  text: "Rename it.",
  quote: [{ kind: "added", text: "new()" }],
  start: { oldLine: null, newLine: 4 },
  rows,
  anchor: { from: 1, to: 1 },
  outdated: false,
  ...over,
})

describe("reviewMessage", () => {
  it("quotes each comment's lines with the file and the line", () => {
    expect(reviewMessage([draft({})])).toBe(
      "My review of the changes, 1 comment:\n\n1. `src/a.ts`, line 4\n```diff\n+new()\n```\nRename it.",
    )
  })

  it("numbers each end of a range on its own side and joins several comments", () => {
    const wide: DiffLine[] = [
      ...rows,
      { kind: "context", text: "end", oldLine: 5, newLine: 5, changed: null },
    ]
    const both = draft({
      rows: wide,
      quote: wide.map(({ kind, text }) => ({ kind, text })),
      anchor: { from: 0, to: 2 },
    })
    const message = reviewMessage([both, draft({ text: "Two." })])
    expect(message).toContain("2 comments")
    expect(message).toContain("lines 4–5")
  })

  it("says so when the lines are gone", () => {
    expect(reviewMessage([draft({ rows: null, anchor: null, outdated: true })])).toContain(
      "outdated",
    )
  })

  it("gives only the start of a comment whose diff is not at hand", () => {
    expect(reviewMessage([draft({ rows: null, anchor: null })])).toContain("from line 4")
  })

  it("widens the fence around quoted backticks", () => {
    const message = reviewMessage([draft({ quote: [{ kind: "added", text: "```" }] })])
    expect(message).toContain("````diff")
  })
})
