import { type MessageQuote, readQuote } from "./message-quote.ts"

export type MessageBlock =
  | { readonly type: "text"; readonly text: string }
  | { readonly type: "paste"; readonly text: string }
  | { readonly type: "quote"; readonly quote: MessageQuote }

// Attributes hold no `<`, so a run of broken openings is not read again from each one.
const OPEN = /<(pasted|quoted)-text chars="(\d+)"([^<>\n]*)>\n/g

const readBlock = (kind: string, attributes: string, text: string): MessageBlock | null => {
  if (kind === "pasted") return attributes === "" ? { type: "paste", text } : null
  const quote = readQuote(attributes, text)
  return quote && { type: "quote", quote }
}

// One pass for both kinds, so a block written inside another one stays its text.
export const splitBlocks = (text: string): ReadonlyArray<MessageBlock> => {
  const parts: Array<MessageBlock> = []
  const open = new RegExp(OPEN)
  let at = 0
  for (let match = open.exec(text); match !== null; match = open.exec(text)) {
    const [tag, kind, chars, attributes] = match
    const start = match.index + tag.length
    const end = start + Number(chars)
    const close = `\n</${kind}-text>`
    const block = text.startsWith(close, end)
      ? readBlock(kind!, attributes!, text.slice(start, end))
      : null
    if (block === null) continue
    if (match.index > at) parts.push({ type: "text", text: text.slice(at, match.index) })
    parts.push(block)
    at = end + close.length
    open.lastIndex = at
  }
  if (at < text.length) parts.push({ type: "text", text: text.slice(at) })
  return parts
}

const LABELS = { paste: "[Pasted text]", quote: "[Quote]" } as const

export const withBlockLabels = (text: string): string =>
  splitBlocks(text)
    .map((part) => (part.type === "text" ? part.text : LABELS[part.type]))
    .join("")
