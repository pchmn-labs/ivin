// Text of the transcript the user quotes in a message.
export interface MessageQuote {
  readonly text: string
  readonly itemId: string
  // Absent for a selected text that no message holds alone, such as a tool call's output.
  readonly role?: "user" | "assistant"
  // Offsets in the message's drawn text; absent for a whole message.
  readonly range?: { readonly start: number; readonly end: number }
}

const WRITERS = { user: "user", assistant: "agent" } as const

// `chars` and the line breaks around the text follow the pasted text's block.
export const quotedBlock = ({ text, itemId, role, range }: MessageQuote) => {
  const from = role === undefined ? "" : ` from="${WRITERS[role]}"`
  const at = range === undefined ? "" : ` start="${range.start}" end="${range.end}"`
  const item = encodeURIComponent(itemId)
  return `<quoted-text chars="${text.length}"${from} item="${item}"${at}>\n${text}\n</quoted-text>`
}

const ATTRIBUTES = /^(?: from="(user|agent)")? item="([^"]+)"(?: start="(\d+)" end="(\d+)")?$/

const decoded = (item: string) => {
  try {
    return decodeURIComponent(item)
  } catch {
    return null
  }
}

export const readQuote = (attributes: string, text: string): MessageQuote | null => {
  const [, from, item, start, end] = ATTRIBUTES.exec(attributes) ?? []
  const itemId = item === undefined ? null : decoded(item)
  if (itemId === null) return null
  return {
    text,
    itemId,
    ...(from !== undefined && { role: from === "user" ? "user" : "assistant" }),
    ...(start !== undefined && { range: { start: Number(start), end: Number(end) } }),
  }
}
