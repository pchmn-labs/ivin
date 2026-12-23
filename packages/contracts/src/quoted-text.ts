export interface QuotedText {
  readonly text: string
  // The transcript item the text comes from.
  readonly itemId: string
  // Absent for a text no message holds alone, such as a tool call's output.
  readonly role?: "user" | "assistant"
  // Where the text is in the message as drawn; absent for a whole message.
  readonly range?: { readonly start: number; readonly end: number }
}

const WRITERS = { user: "user", assistant: "agent" } as const

// `chars` and the line breaks around the text follow the pasted text's block.
export const quotedBlock = ({ text, itemId, role, range }: QuotedText) => {
  const from = role === undefined ? "" : ` from="${WRITERS[role]}"`
  const at = range === undefined ? "" : ` start="${range.start}" end="${range.end}"`
  return `<quoted-text chars="${text.length}"${from} item="${itemId}"${at}>\n${text}\n</quoted-text>`
}

const ATTRIBUTES = /^(?: from="(user|agent)")? item="([^"]+)"(?: start="(\d+)" end="(\d+)")?$/

export const readQuote = (attributes: string, text: string): QuotedText | null => {
  const match = ATTRIBUTES.exec(attributes)
  if (match === null) return null
  const [, from, itemId, start, end] = match
  return {
    text,
    itemId: itemId!,
    ...(from !== undefined && { role: from === "user" ? "user" : "assistant" }),
    ...(start !== undefined && { range: { start: Number(start), end: Number(end) } }),
  }
}
