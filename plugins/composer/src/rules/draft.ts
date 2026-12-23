import { withBlockLabels, type Draft, type Session } from "@ivin/plugin-api/ui"

export const withUnsentMessage = (draft: Draft, failure: { readonly message: string }): Draft =>
  draft.text === "" ? { ...draft, text: failure.message } : draft

// The block format of `@ivin/contracts/attached-file`.
const ATTACHED_FILE = /<attached-file bytes="\d+">(?:[^\n]*?[/\\])?([^<\n/\\]+)<\/attached-file>/g

export const pendingText = (message: Session["pendingMessages"][number]) =>
  withBlockLabels(message.text).replace(ATTACHED_FILE, "[$1]") ||
  message.images.map((image) => `[Image #${image.number}]`).join(" ")
