import type { QuotedLine } from "./review-anchor.ts"

const SIGNS = { context: " ", added: "+", deleted: "−" } as const

export const quoteText = (quote: ReadonlyArray<QuotedLine>) =>
  quote.map((line) => `${SIGNS[line.kind]}${line.text}`)
