import type { Draft } from "@ivin/plugin-api/ui"

export const withProposal = (draft: Draft, text: string): Draft => ({
  ...draft,
  text: draft.text.trim() === "" ? text : `${draft.text}\n\n${text}`,
})
