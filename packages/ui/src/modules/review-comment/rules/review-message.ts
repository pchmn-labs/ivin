import type { DiffLine } from "@ivin/contracts/file"
import type { LineStart, QuotedLine, RowRange } from "./review-anchor.ts"

export interface ReviewDraft {
  readonly path: string
  readonly text: string
  readonly quote: ReadonlyArray<QuotedLine>
  readonly start: LineStart
  // Where the quoted lines are in the file's diff now. Null when the diff is not at hand.
  readonly rows: ReadonlyArray<DiffLine> | null
  readonly anchor: RowRange | null
  // The diff was read and no longer holds the quoted lines.
  readonly outdated: boolean
}

const SIGNS = { context: " ", added: "+", deleted: "-" } as const

const shownNumberOf = (row: DiffLine) => (row.kind === "deleted" ? row.oldLine : row.newLine)

export const lineLabel = (draft: ReviewDraft) => {
  const { rows, anchor, start } = draft
  if (rows === null || anchor === null) {
    const line = start.newLine ?? start.oldLine ?? "?"
    return draft.outdated
      ? `near line ${line}, outdated: its lines are no longer in the diff`
      : `from line ${line}`
  }
  const first = shownNumberOf(rows[anchor.from]!)
  const last = shownNumberOf(rows[anchor.to]!)
  return first === last ? `line ${first}` : `lines ${first}–${last}`
}

const fenceOf = (lines: ReadonlyArray<string>) => {
  const longest = Math.max(
    0,
    ...lines.flatMap((line) => [...line.matchAll(/`+/g)].map((m) => m[0].length)),
  )
  return "`".repeat(Math.max(3, longest + 1))
}

export const reviewMessage = (drafts: ReadonlyArray<ReviewDraft>) => {
  const sections = drafts.map((draft, index) => {
    const quoted = draft.quote.map((line) => `${SIGNS[line.kind]}${line.text}`)
    const fence = fenceOf(quoted)
    return [
      `${index + 1}. \`${draft.path}\`, ${lineLabel(draft)}`,
      `${fence}diff`,
      ...quoted,
      fence,
      draft.text,
    ].join("\n")
  })
  const count = drafts.length === 1 ? "1 comment" : `${drafts.length} comments`
  return `My review of the changes, ${count}:\n\n${sections.join("\n\n")}`
}
