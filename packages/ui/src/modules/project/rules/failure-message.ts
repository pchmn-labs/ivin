import type { ActionFailure } from "@ivin/plugin-api/ui"

export const openProjectFailure = (error: unknown): ActionFailure =>
  typeof error === "object" &&
  error !== null &&
  "_tag" in error &&
  error._tag === "WorkspaceUnreadable"
    ? { text: "The workspace file could not be read, or lists no folder.", retryable: true }
    : { text: "The folder was not opened.", retryable: true }

export const isNotTrusted = (
  error: unknown,
): error is { readonly _tag: "ProjectNotTrusted"; readonly folders?: ReadonlyArray<string> } =>
  typeof error === "object" &&
  error !== null &&
  "_tag" in error &&
  error._tag === "ProjectNotTrusted"

export const projectIconFailure = (error: unknown): string => {
  const reason =
    typeof error === "object" && error !== null && "reason" in error ? error.reason : undefined
  if (reason === "too-large") return "This image is over 1 MB. Choose a smaller one."
  if (reason === "type")
    return "This file is not a PNG, JPEG, WebP or SVG image. Choose another file."
  if (reason === "unreadable") return "This file could not be read. Choose another file."
  return "The icon was not changed. Try again."
}
