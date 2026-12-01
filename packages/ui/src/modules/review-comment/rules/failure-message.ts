import type { ActionFailure } from "@ivin/plugin-api/ui"
import { errorTag } from "../../../shared/rules/error-tag.ts"

export const addReviewCommentFailure = (): ActionFailure => ({
  text: "The comment was not saved. Try again.",
  retryable: true,
})

export const updateReviewCommentFailure = (error: unknown): ActionFailure =>
  errorTag(error) === "ReviewCommentNotFound"
    ? { text: "This comment no longer exists.", retryable: false }
    : { text: "The comment was not saved. Try again.", retryable: true }

export const removeReviewCommentFailure = (): ActionFailure => ({
  text: "The comment could not be removed. Try again.",
  retryable: true,
})

export const clearReviewCommentsFailure = (): ActionFailure => ({
  text: "The comments could not be cleared. Try again.",
  retryable: true,
})
