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

export const startOf = (row: DiffLine): LineStart => ({
  oldLine: row.oldLine,
  newLine: row.newLine,
})

const numberOf = (row: DiffLine) => row.newLine ?? row.oldLine ?? 0

const matchesAt = (rows: ReadonlyArray<DiffLine>, quote: ReadonlyArray<QuotedLine>, at: number) =>
  quote.every((line, offset) => {
    const row = rows[at + offset]
    return row !== undefined && row.kind === line.kind && row.text === line.text
  })

// A comment stays on its lines when they keep their text, wherever they moved to; with
// none left in the diff it is outdated (null). The match closest to the old place wins.
export const anchorOf = (
  comment: { readonly quote: ReadonlyArray<QuotedLine>; readonly start: LineStart },
  rows: ReadonlyArray<DiffLine>,
): RowRange | null => {
  const { quote, start } = comment
  if (quote.length === 0) return null
  const wanted = start.newLine ?? start.oldLine ?? 0
  let best: number | null = null
  for (let at = 0; at + quote.length <= rows.length; at++) {
    if (!matchesAt(rows, quote, at)) continue
    const row = rows[at]!
    if (row.oldLine === start.oldLine && row.newLine === start.newLine) return range(at, quote)
    if (
      best === null ||
      Math.abs(numberOf(row) - wanted) < Math.abs(numberOf(rows[best]!) - wanted)
    )
      best = at
  }
  return best === null ? null : range(best, quote)
}

const range = (at: number, quote: ReadonlyArray<QuotedLine>): RowRange => ({
  from: at,
  to: at + quote.length - 1,
})
