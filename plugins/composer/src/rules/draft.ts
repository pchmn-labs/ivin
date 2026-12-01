import type { Draft, Session } from "@ivin/plugin-api/ui"

export const withRelaunchMessage = (draft: Draft, failure: { readonly message: string }): Draft =>
  draft.text === "" ? { ...draft, text: failure.message } : draft

const PASTED_TEXT = /<pasted-text chars="\d+">\n[\s\S]*?\n<\/pasted-text>/g

export const pendingText = (message: Session["pendingMessages"][number]) =>
  message.text.replace(PASTED_TEXT, "[Pasted text]") ||
  message.images.map((image) => `[Image #${image.number}]`).join(" ")
