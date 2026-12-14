import type { SentMessage } from "@ivin/contracts/transcript"
import type { ActionFailure, Draft } from "@ivin/plugin-api/ui"

export type RecallDirection = "older" | "newer"

export interface Recall {
  // Newest first.
  readonly messages: ReadonlyArray<SentMessage>
  readonly index: number
  // The draft the first recall replaced, given back past the newest message.
  readonly saved: Draft
  // The draft the last recall put in the field; once the user changes it, it is theirs.
  readonly shown: Draft
}

export const sameDraft = (a: Draft, b: Draft) =>
  a.text === b.text &&
  a.images.length === b.images.length &&
  a.images.every((image, index) => image.id === b.images[index]?.id)

export const isRecalled = (recall: Recall | null, draft: Draft) =>
  recall !== null && sameDraft(recall.shown, draft)

// An empty list keeps a recall whose `shown` is the user's own draft.
export const showsRecalledMessage = (recall: Recall | null, draft: Draft) =>
  isRecalled(recall, draft) && recall!.index >= 0

export const recallListFailure: ActionFailure = {
  text: "Your sent messages could not be loaded.",
  retryable: true,
}

export const unreadImagesFailure = (count: number): ActionFailure => ({
  text:
    count === 1
      ? "An image of this message could not be read, so it was left out."
      : `${count} images of this message could not be read, so they were left out.`,
  retryable: false,
})
