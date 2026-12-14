import type { Draft, Session } from "@ivin/plugin-api/ui"

export const withRelaunchMessage = (draft: Draft, failure: { readonly message: string }): Draft =>
  draft.text === "" ? { ...draft, text: failure.message } : draft

const PASTED_OPEN = '<pasted-text chars="'
const PASTED_CLOSE = "\n</pasted-text>"

// Plugins import no contracts, so this reads the block format of `@ivin/contracts/pasted-text` itself.
const withPastedLabels = (text: string): string => {
  let out = ""
  let at = 0
  for (let open = text.indexOf(PASTED_OPEN); open !== -1; open = text.indexOf(PASTED_OPEN, at)) {
    const sizeEnd = text.indexOf('">\n', open + PASTED_OPEN.length)
    const size = sizeEnd === -1 ? NaN : Number(text.slice(open + PASTED_OPEN.length, sizeEnd))
    const end = sizeEnd + 3 + size
    if (!Number.isInteger(size) || !text.startsWith(PASTED_CLOSE, end)) {
      out += text.slice(at, open + 1)
      at = open + 1
      continue
    }
    out += `${text.slice(at, open)}[Pasted text]`
    at = end + PASTED_CLOSE.length
  }
  return out + text.slice(at)
}

// The block format of `@ivin/contracts/attached-file`.
const ATTACHED_FILE = /<attached-file bytes="\d+">(?:[^<\n]*[/\\])?([^<\n/\\]+)<\/attached-file>/g

export const pendingText = (message: Session["pendingMessages"][number]) =>
  withPastedLabels(message.text).replace(ATTACHED_FILE, "[$1]") ||
  message.images.map((image) => `[Image #${image.number}]`).join(" ")
