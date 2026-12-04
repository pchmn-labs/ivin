import type { ActionFailure } from "@ivin/plugin-api/ui"
import { errorTag } from "../../../shared/rules/error-tag.ts"

export const jumpFailure = (error: unknown): ActionFailure =>
  errorTag(error) === "TranscriptItemNotFound"
    ? { text: "This part of the transcript no longer exists.", retryable: false }
    : { text: "The transcript could not be loaded. Try again.", retryable: true }
