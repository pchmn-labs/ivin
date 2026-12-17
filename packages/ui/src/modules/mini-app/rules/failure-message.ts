import type { ActionFailure, MiniAppRunFailure } from "@ivin/plugin-api/ui"
import { errorTag } from "../../../shared/rules/error-tag.ts"

const gone: ActionFailure = { text: "This mini-app no longer exists.", retryable: false }

export const attachMiniAppFailure = (error: unknown): MiniAppRunFailure => {
  const tag = errorTag(error)
  if (tag === "MiniAppNotFound" || tag === "MiniAppRunNotFound")
    return { kind: "notFound", text: gone.text }
  if (tag === "MiniAppNotTrusted")
    return {
      kind: "notTrusted",
      text: "This copy differs from the version you trusted. Start it in edit mode from its session to run it.",
    }
  return { kind: "other", text: "ivin could not reach this mini-app's run." }
}

export const startMiniAppFailure = (error: unknown): ActionFailure => {
  const tag = errorTag(error)
  if (tag === "MiniAppNotFound" || tag === "MiniAppRunNotFound") return gone
  if (tag === "MiniAppNotTrusted")
    return {
      text: "This mini-app changed since you trusted it, so ivin does not run it. Trust this version first.",
      retryable: false,
    }
  return { text: "The mini-app could not be started. Retry.", retryable: true }
}

export const stopMiniAppFailure = (error: unknown): ActionFailure =>
  errorTag(error) === "MiniAppNotFound"
    ? gone
    : { text: "The mini-app could not be stopped. Retry.", retryable: true }

export const trustMiniAppFailure = (error: unknown): ActionFailure =>
  errorTag(error) === "MiniAppNotFound"
    ? gone
    : { text: "The mini-app could not be trusted. Retry.", retryable: true }

export const trustProjectFullyFailure: ActionFailure = {
  text: "ivin could not turn on full trust for this project. Retry.",
  retryable: true,
}

export const startMiniAppEditFailure = (error: unknown): ActionFailure => {
  const tag = errorTag(error)
  if (tag === "MiniAppNotFound" || tag === "MiniAppRunNotFound") return gone
  if (tag === "SessionNotFound")
    return {
      text: "This session no longer exists, so edit mode cannot start from it.",
      retryable: false,
    }
  if (tag === "WorkingFolderDeleted")
    return {
      text: "This session's working folder was deleted, so edit mode cannot start from it. Pick another session.",
      retryable: false,
    }
  return { text: "Edit mode could not be started. Retry.", retryable: true }
}
