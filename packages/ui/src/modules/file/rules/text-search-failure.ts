import type { GitFailed, InvalidSearchPattern } from "@ivin/contracts/file"
import type { TextSearchResult } from "@ivin/plugin-api/ui"
import { errorTag } from "../../../shared/rules/error-tag.ts"

// git's reason starts with where it found the pattern: "fatal: -e option, 'foo(': ".
const reasonOf = (gitMessage: string) => gitMessage.replace(/^fatal: -e option, '.*?': /s, "")

export const textSearchFailure = (error: unknown): TextSearchResult => {
  switch (errorTag(error)) {
    case "InvalidSearchPattern":
      return { kind: "invalid", reason: reasonOf((error as InvalidSearchPattern).gitMessage) }
    case "WorkingFolderDeleted":
      return { kind: "deleted" }
    case "SessionNotFound":
      return {
        kind: "failed",
        failure: {
          text: "This session no longer exists, so its files cannot be searched.",
          retryable: false,
        },
      }
    case "GitFailed":
      return {
        kind: "failed",
        failure: {
          text: `Git could not search the files: ${(error as GitFailed).gitMessage.trim()}. Retry.`,
          retryable: true,
        },
      }
    default:
      return {
        kind: "failed",
        failure: { text: "The files could not be searched. Retry.", retryable: true },
      }
  }
}
