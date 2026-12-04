import type { ActionFailure } from "@ivin/plugin-api/ui"
import { errorTag } from "../../../shared/rules/error-tag.ts"
import type { SubView } from "@ivin/contracts/tab"
import { pathOf } from "./sub-views.ts"
import { fileName } from "../../file/rules/file-name.ts"

export const openFileFailure = (error: unknown, path: string): ActionFailure =>
  errorTag(error) === "SessionNotFound"
    ? { text: "This session no longer exists, so its files cannot be opened.", retryable: false }
    : {
        text: `${fileName(path)} could not be opened. Retry.`,
        retryable: true,
      }

export const openDiffFailure = (error: unknown, path: string): ActionFailure =>
  errorTag(error) === "SessionNotFound"
    ? { text: "This session no longer exists, so its diffs cannot be opened.", retryable: false }
    : { text: `The diff of ${fileName(path)} could not be opened. Retry.`, retryable: true }

export const openViewFailure = (error: unknown, view: string): ActionFailure => {
  const tag = errorTag(error)
  if (tag === "SessionNotFound")
    return {
      text: "This session no longer exists, so its views cannot be opened.",
      retryable: false,
    }
  if (tag === "ViewNotDeclared")
    return { text: `No active plugin provides the view ${view}.`, retryable: false }
  if (tag === "WrongOpenMethod")
    return {
      text: (error as { outsideSession: boolean }).outsideSession
        ? `The view ${view} opens outside any session: open it with ctx.views.openOutsideSession.`
        : `The view ${view} opens in a session: open it with ctx.views.open.`,
      retryable: false,
    }
  if (tag === "NoProjectOpen")
    return {
      text: `The view ${view} opens as a project's tab, and no project is open.`,
      retryable: false,
    }
  return { text: `The view ${view} could not be opened. Retry.`, retryable: true }
}

export const closeFileFailure = (subView: SubView): string =>
  `${fileName(pathOf(subView) ?? subView.view)} could not be closed. Retry.`

export const switchModeFailure = (fullWidth: boolean): string =>
  fullWidth
    ? "This tab could not switch to full width. Retry."
    : "This tab could not go back beside the chat. Retry."

export const selectSessionTabFailure = "The Session tab could not be selected. Retry."
