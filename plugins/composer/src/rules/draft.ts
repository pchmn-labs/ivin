import type { Draft, Session } from "@ivin/plugin-api/ui"

export const withUnsentMessage = (draft: Draft, failure: { readonly message: string }): Draft =>
  draft.text === "" ? { ...draft, text: failure.message } : draft

const BLOCK_OPEN = /<(pasted|quoted)-text chars="(\d+)"[^>\n]*>\n/g

// Plugins import no contracts, so this reads the block formats of `@ivin/contracts/message-block` itself.
const withBlockLabels = (text: string): string => {
  let out = ""
  let at = 0
  for (const match of text.matchAll(BLOCK_OPEN)) {
    if (match.index < at) continue
    const [tag, kind, chars] = match
    const end = match.index + tag.length + Number(chars)
    const close = `\n</${kind}-text>`
    if (!text.startsWith(close, end)) continue
    out += `${text.slice(at, match.index)}${kind === "pasted" ? "[Pasted text]" : "[Quote]"}`
    at = end + close.length
  }
  return out + text.slice(at)
}

// The block format of `@ivin/contracts/attached-file`.
const ATTACHED_FILE = /<attached-file bytes="\d+">(?:[^\n]*?[/\\])?([^<\n/\\]+)<\/attached-file>/g

export const pendingText = (message: Session["pendingMessages"][number]) =>
  withBlockLabels(message.text).replace(ATTACHED_FILE, "[$1]") ||
  message.images.map((image) => `[Image #${image.number}]`).join(" ")
