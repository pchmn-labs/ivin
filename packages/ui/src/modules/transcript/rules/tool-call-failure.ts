import type { ActionFailure } from "@ivin/plugin-api/ui"
import { errorTag } from "../../../shared/rules/error-tag.ts"

export const toolCallFailure = (error: unknown): ActionFailure =>
  errorTag(error) === "TranscriptItemNotFound"
    ? { text: "This tool call is no longer in the transcript.", retryable: false }
    : { text: "The tool call could not be loaded. Try again.", retryable: true }
