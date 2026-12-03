const OPEN = '<pasted-text chars="'
const CLOSE = "\n</pasted-text>"

const maxLines = 20
const maxChars = 3000

export type PastedPart =
  | { readonly type: "text"; readonly text: string }
  | { readonly type: "paste"; readonly text: string }

export const lineCount = (text: string) => text.replace(/\n$/, "").split("\n").length

export const isBigPaste = (text: string) => text.length > maxChars || lineCount(text) > maxLines

// The agent reads the text as it is; `chars` lets the window find the end of a block whatever it holds.
export const pastedBlock = (text: string) => `${OPEN}${text.length}">\n${text}${CLOSE}`

export const splitPastes = (text: string): ReadonlyArray<PastedPart> => {
  const parts: Array<PastedPart> = []
  let at = 0
  for (let open = text.indexOf(OPEN); open !== -1; open = text.indexOf(OPEN, at)) {
    const sizeEnd = text.indexOf('">\n', open + OPEN.length)
    const size = sizeEnd === -1 ? NaN : Number(text.slice(open + OPEN.length, sizeEnd))
    const start = sizeEnd + 3
    if (!Number.isInteger(size) || !text.startsWith(CLOSE, start + size)) {
      const next = text.indexOf(OPEN, open + 1)
      if (next === -1) break
      parts.push({ type: "text", text: text.slice(at, next) })
      at = next
      continue
    }
    if (open > at) parts.push({ type: "text", text: text.slice(at, open) })
    parts.push({ type: "paste", text: text.slice(start, start + size) })
    at = start + size + CLOSE.length
  }
  if (at < text.length) parts.push({ type: "text", text: text.slice(at) })
  return parts
}

export const withPastedLabels = (text: string): string =>
  splitPastes(text)
    .map((part) => (part.type === "paste" ? "[Pasted text]" : part.text))
    .join("")
