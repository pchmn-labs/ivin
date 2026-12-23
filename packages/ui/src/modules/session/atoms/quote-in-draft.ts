import type { QuotedText } from "@ivin/contracts/quoted-text"
import type { AtomRegistry } from "effect/reactivity"
import { copiedText } from "../../transcript/rules/message-parts.ts"
import { withQuote } from "../rules/draft.ts"
import { draftOf } from "./draft.ts"

// False when the field cannot take it now, as while it is inert.
type InsertQuote = (quote: QuotedText) => boolean

const fields = new Map<string, InsertQuote>()

export const registerQuoteField = (sessionId: string, insert: InsertQuote) => {
  fields.set(sessionId, insert)
  return () => {
    if (fields.get(sessionId) === insert) fields.delete(sessionId)
  }
}

export const quoteInDraft = (
  registry: AtomRegistry.AtomRegistry,
  sessionId: string,
  quote: QuotedText,
) => {
  // A whole message comes as written, with its own blocks; a selection is already what the user reads.
  const whole = quote.role !== undefined && quote.range === undefined
  const read = whole ? { ...quote, text: copiedText(quote.text, []) } : quote
  if (fields.get(sessionId)?.(read)) return
  registry.update(draftOf(sessionId), (draft) => withQuote(draft, read))
}
