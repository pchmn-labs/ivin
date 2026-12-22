export type GhFailureKind =
  | "missing"
  | "no-folder"
  | "not-logged-in"
  | "rate-limit"
  | "network"
  | "not-found"
  | "no-repo"
  | "other"

export interface GhFailure {
  readonly kind: GhFailureKind
  readonly detail: string
}

const firstLine = (text: string) =>
  (
    text
      .split("\n")
      .map((line) => line.trim())
      .find((line) => line !== "") ?? ""
  ).slice(0, 160)

// `rejected` is the message of an exec that never ran to an exit code (not found, killed on its time limit, refused).
export const classifyGhFailure = (
  failure: { readonly rejected: string } | { readonly stderr: string },
): GhFailure => {
  if ("rejected" in failure) {
    const detail = firstLine(failure.rejected)
    if (failure.rejected.startsWith("Working folder not found:"))
      return { kind: "no-folder", detail }
    if (/ENOENT/.test(failure.rejected)) return { kind: "missing", detail }
    if (/timed? ?out|timeout/i.test(failure.rejected)) return { kind: "network", detail }
    return { kind: "other", detail }
  }
  const stderr = failure.stderr
  const detail = firstLine(stderr)
  if (/gh auth login|not logged in|authentication required|bad credentials/i.test(stderr)) {
    return { kind: "not-logged-in", detail }
  }
  if (/API rate limit|secondary rate limit/i.test(stderr)) return { kind: "rate-limit", detail }
  if (/none of the git remotes|not a git repository|no git remotes/i.test(stderr)) {
    return { kind: "no-repo", detail }
  }
  if (/HTTP 404|Not Found|Could not resolve to/i.test(stderr)) return { kind: "not-found", detail }
  if (
    /HTTP 50[234]|error connecting|could not resolve host|dial tcp|network is unreachable|ECONN|ENOTFOUND|ETIMEDOUT|timeout|i\/o timeout|EAI_AGAIN/i.test(
      stderr,
    )
  ) {
    return { kind: "network", detail }
  }
  return { kind: "other", detail }
}

export const failureMessage = (failure: GhFailure): string => {
  switch (failure.kind) {
    case "missing":
      return "gh is not installed, or not on the PATH ivin reads, so the pull request's status cannot be read."
    case "no-folder":
      return "The session's working folder no longer exists, so the pull request's status cannot be read."
    case "not-logged-in":
      return "gh is not logged in. Run gh auth login."
    case "rate-limit":
      return "GitHub's rate limit is reached. The status is read again at the next check."
    case "network":
      return "GitHub could not be reached. The status is read again at the next check."
    case "not-found":
      return "GitHub does not show this pull request to the account gh uses."
    case "no-repo":
      return "This folder has no GitHub repository."
    case "other":
      return failure.detail === ""
        ? "gh failed to read the pull request's status. It is read again at the next check."
        : `gh failed: ${failure.detail}`
  }
}

export const referencesFailure = (failure: GhFailure): string => {
  switch (failure.kind) {
    case "missing":
      return "gh is not installed, or not on the PATH ivin reads, so issues and pull requests cannot be listed."
    case "no-folder":
      return "The session's working folder no longer exists, so issues and pull requests cannot be listed."
    case "not-logged-in":
      return "gh is not logged in. Run gh auth login."
    case "rate-limit":
      return "GitHub's rate limit is reached."
    case "network":
      return "GitHub could not be reached."
    default:
      return failure.detail === ""
        ? "gh failed to list issues and pull requests."
        : `gh failed: ${failure.detail}`
  }
}

// `login`: the account the query ran as, null for gh's active one.
export const queryFailure = (failure: GhFailure, login: string | null): string => {
  switch (failure.kind) {
    case "missing":
      return "gh is not installed, or not on the PATH ivin reads, so GitHub cannot be queried."
    case "not-logged-in":
      return login === null
        ? "gh is not logged in. Run gh auth login."
        : `gh is not logged in as ${login}, the project's account. Run gh auth login.`
    case "network":
      return "GitHub could not be reached."
    default:
      return failure.detail === "" ? "gh failed to run the query." : `gh failed: ${failure.detail}`
  }
}

export const issuesDisabled = (failure: GhFailure) => /disabled issues/i.test(failure.detail)

export class GhError extends Error {
  readonly failure: GhFailure
  constructor(failure: GhFailure) {
    super(failureMessage(failure))
    this.failure = failure
  }
}
