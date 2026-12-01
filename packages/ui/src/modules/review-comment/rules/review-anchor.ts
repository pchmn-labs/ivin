import type { DiffLine } from "@ivin/contracts/file"

export interface QuotedLine {
  readonly kind: DiffLine["kind"]
  readonly text: string
}

export interface LineStart {
  readonly oldLine: number | null
  readonly newLine: number | null
}

// Rows of a file's diff document, first to last, inclusive.
export interface RowRange {
  readonly from: number
  readonly to: number
}

// A range holds at least its first row.
export const quoteOf = (
  rows: ReadonlyArray<DiffLine>,
  { from, to }: RowRange,
): [QuotedLine, ...QuotedLine[]] =>
  rows.slice(from, to + 1).map(({ kind, text }) => ({ kind, text })) as [
    QuotedLine,
    ...QuotedLine[],
  ]

// The first added or deleted row, or the first row of a diff with neither.
export const firstChangedRow = (rows: ReadonlyArray<DiffLine>): number =>
  Math.max(
    rows.findIndex((row) => row.kind !== "context"),
    0,
  )

export const startOf = (row: DiffLine): LineStart => ({
  oldLine: row.oldLine,
  newLine: row.newLine,
})

const matchesAt = (rows: ReadonlyArray<DiffLine>, quote: ReadonlyArray<QuotedLine>, at: number) =>
  quote.every((line, offset) => {
    const row = rows[at + offset]
    return row !== undefined && row.kind === line.kind && row.text === line.text
  })

// Where the quoted lines are now: a comment follows its lines when others are added above them.
// Several matches away from the old place are ambiguous, so the comment is outdated.
export const anchorOf = (
  comment: { readonly quote: ReadonlyArray<QuotedLine>; readonly start: LineStart },
  rows: ReadonlyArray<DiffLine>,
): RowRange | null => {
  const { quote, start } = comment
  const matches: number[] = []
  for (let at = 0; at + quote.length <= rows.length; at++) {
    if (!matchesAt(rows, quote, at)) continue
    const row = rows[at]!
    if (row.oldLine === start.oldLine && row.newLine === start.newLine) return range(at, quote)
    matches.push(at)
  }
  return matches.length === 1 ? range(matches[0]!, quote) : null
}

const range = (at: number, quote: ReadonlyArray<QuotedLine>): RowRange => ({
  from: at,
  to: at + quote.length - 1,
})
