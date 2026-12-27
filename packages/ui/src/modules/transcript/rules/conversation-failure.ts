import type { ActionFailure } from "@ivin/plugin-api/ui"

export const conversationFailure: ActionFailure = {
  text: "The conversation could not be loaded. Try again.",
  retryable: true,
}
