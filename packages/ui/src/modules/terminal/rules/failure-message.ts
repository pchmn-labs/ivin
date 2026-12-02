import type { ActionFailure } from "@ivin/plugin-api/ui"
import { errorTag } from "../../../shared/rules/error-tag.ts"

export const openTerminalFailure = (error: unknown): ActionFailure => {
  const tag = errorTag(error)
  if (tag === "SessionNotFound")
    return { text: "This session no longer exists, so no terminal can open.", retryable: false }
  if (tag === "WorkingFolderDeleted")
    return {
      text: "This session's working folder was deleted, so no terminal can open there. Pick another folder.",
      retryable: false,
    }
  if (tag === "ProjectNotTrusted")
    return {
      text: "This session's folder is in no trusted project, so ivin does not run a shell there. Open the folder as a project and trust it.",
      retryable: false,
    }
  if (tag === "TerminalFolderNotFound" || tag === "PathOutsideWorkingFolder")
    return {
      text: "This folder no longer exists in the session's working folder, so no terminal can open there.",
      retryable: false,
    }
  return { text: "The terminal could not be opened. Retry.", retryable: true }
}

export const restartTerminalFailure = (error: unknown): ActionFailure =>
  errorTag(error) === "TerminalNotFound"
    ? { text: "This terminal no longer exists.", retryable: false }
    : { text: "The new shell could not be started. Retry.", retryable: true }

export const renameTerminalFailure = (error: unknown): ActionFailure =>
  errorTag(error) === "TerminalNotFound"
    ? { text: "This terminal no longer exists.", retryable: false }
    : { text: "The terminal could not be renamed. Retry.", retryable: true }

export const closeTerminalFailure: ActionFailure = {
  text: "The terminal could not be closed. Retry.",
  retryable: true,
}
