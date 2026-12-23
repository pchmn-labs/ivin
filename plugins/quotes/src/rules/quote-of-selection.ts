import type { MessageQuote, TranscriptSelection } from "@ivin/plugin-api/ui"

export const quoteOfSelection = ({
  text,
  itemIds,
  parts,
}: TranscriptSelection): MessageQuote | null => {
  const [itemId] = itemIds
  if (itemId === undefined) return null
  const [part] = parts
  if (part === undefined || parts.length > 1 || itemIds.some((id) => id !== part.itemId))
    return { itemId, text }
  // `text` has the line breaks between paragraphs that the part's drawn text lacks.
  return { itemId, role: part.role, text, range: { start: part.start, end: part.end } }
}
