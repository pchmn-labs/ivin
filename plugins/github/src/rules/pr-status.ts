import type { PrAnnotationData } from "@ivin/plugin-api/server"
import { githubIssueUrl } from "./github-url.ts"
import { isRecord } from "./is-record.ts"

export const POLL_EVERY = 180_000
export const POLL_EVERY_WHILE_PENDING = 30_000
export const POLL_TICK = 15_000

type Fields = Pick<
  PrAnnotationData,
  | "title"
  | "state"
  | "checks"
  | "checkCounts"
  | "review"
  | "merge"
  | "activityAt"
  | "closes"
  | "base"
  | "head"
>

const FAILED = new Set([
  "FAILURE",
  "TIMED_OUT",
  "CANCELLED",
  "ACTION_REQUIRED",
  "STARTUP_FAILURE",
  "ERROR",
])

const text = (value: unknown): string => (typeof value === "string" ? value : "")

type CheckOutcome = "passed" | "failed" | "pending"

// A check run reports `status` then `conclusion`; a commit status reports `state`.
const outcomeOf = (item: Record<string, unknown>): CheckOutcome => {
  if (item.__typename === "StatusContext" || "state" in item) {
    const state = text(item.state)
    if (state === "PENDING" || state === "EXPECTED") return "pending"
    return FAILED.has(state) ? "failed" : "passed"
  }
  if (text(item.status) !== "COMPLETED") return "pending"
  return FAILED.has(text(item.conclusion)) ? "failed" : "passed"
}

// A queued re-run has no real `startedAt`, so an unfinished run always counts as the newest.
const startOf = (item: Record<string, unknown>): string =>
  text(item.status) === "COMPLETED" ? text(item.startedAt) : "\uffff"

// A re-run (new push, added label) leaves the superseded run in the rollup: keep the latest per check.
const latestRuns = (rollup: unknown[]): Record<string, unknown>[] => {
  const latest = new Map<string, Record<string, unknown>>()
  const others: Record<string, unknown>[] = []
  for (const item of rollup) {
    if (!isRecord(item)) continue
    if (item.__typename !== "CheckRun" || text(item.name) === "") {
      others.push(item)
      continue
    }
    const key = `${text(item.workflowName)}\0${text(item.name)}`
    const seen = latest.get(key)
    if (seen === undefined || startOf(item) >= startOf(seen)) latest.set(key, item)
  }
  return [...latest.values(), ...others]
}

const runIdOf = (item: Record<string, unknown>): number | null => {
  const id = /\/actions\/runs\/(\d+)\//.exec(text(item.detailsUrl))?.[1]
  return id === undefined ? null : Number(id)
}

// A newer run of the workflow cancelled it, and may not have created all its jobs yet.
const withoutCancelledByNewerRun = (rollup: unknown[]): unknown[] => {
  const newest = new Map<string, number>()
  for (const item of rollup) {
    if (!isRecord(item)) continue
    const id = runIdOf(item)
    if (id === null) continue
    const workflow = text(item.workflowName)
    newest.set(workflow, Math.max(id, newest.get(workflow) ?? 0))
  }
  return rollup.filter((item) => {
    if (!isRecord(item) || text(item.conclusion) !== "CANCELLED") return true
    const id = runIdOf(item)
    return id === null || id >= (newest.get(text(item.workflowName)) ?? 0)
  })
}

export const checksOf = (rollup: unknown): Pick<Fields, "checks" | "checkCounts"> => {
  if (!Array.isArray(rollup) || rollup.length === 0) return {}
  const counts = { passed: 0, failed: 0, pending: 0 }
  for (const item of latestRuns(withoutCancelledByNewerRun(rollup))) counts[outcomeOf(item)] += 1
  if (counts.passed + counts.failed + counts.pending === 0) return {}
  const checks = counts.failed > 0 ? "failing" : counts.pending > 0 ? "pending" : "passing"
  return { checks, checkCounts: counts }
}

export const reviewOf = (decision: unknown): Fields["review"] => {
  switch (decision) {
    case "APPROVED":
      return "approved"
    case "CHANGES_REQUESTED":
      return "changes_requested"
    case "REVIEW_REQUIRED":
      return "review_required"
    default:
      return undefined
  }
}

// GitHub computes mergeability lazily, so UNKNOWN keeps what an earlier check found.
export const mergeOf = (
  mergeable: unknown,
  mergeState: unknown,
  last: PrAnnotationData["merge"],
): PrAnnotationData["merge"] => {
  if (mergeable === "CONFLICTING" || mergeState === "DIRTY") return "conflict"
  if (mergeable === "UNKNOWN" || mergeState === "UNKNOWN") return last
  if (mergeState === "CLEAN" || mergeState === "HAS_HOOKS" || mergeState === "UNSTABLE") {
    return "ready"
  }
  return "blocked"
}

export const stateOf = (state: unknown, isDraft: unknown): PrAnnotationData["state"] => {
  if (state === "MERGED") return "merged"
  if (state === "CLOSED") return "closed"
  if (state === "OPEN") return isDraft === true ? "draft" : "open"
  return undefined
}

export const closedIssuesOf = (references: unknown): ReadonlyArray<string> => {
  if (!Array.isArray(references)) return []
  const urls = references.flatMap((reference) => {
    const url =
      isRecord(reference) && typeof reference.url === "string"
        ? githubIssueUrl(reference.url)
        : null
    return url === null ? [] : [url]
  })
  return [...new Set(urls)]
}

// The description in a `gh pr view --json` view, empty when there is none.
export const prBodyOf = (json: string): string => {
  try {
    const view: unknown = JSON.parse(json)
    return isRecord(view) && typeof view.body === "string" ? view.body : ""
  } catch {
    return ""
  }
}

// The fields of a `gh pr view --json` view; null when the output is not that.
export const readPrView = (json: string, lastMerge: PrAnnotationData["merge"]): Fields | null => {
  let view: unknown
  try {
    view = JSON.parse(json)
  } catch {
    return null
  }
  if (!isRecord(view)) return null
  const state = stateOf(view.state, view.isDraft)
  if (state === undefined) return null
  const finished = state === "merged" || state === "closed"
  const review = reviewOf(view.reviewDecision)
  const closes = closedIssuesOf(view.closingIssuesReferences)
  const merge = finished ? undefined : mergeOf(view.mergeable, view.mergeStateStatus, lastMerge)
  return {
    state,
    ...(typeof view.title === "string" ? { title: view.title } : {}),
    ...checksOf(view.statusCheckRollup),
    ...(review === undefined ? {} : { review }),
    ...(merge === undefined ? {} : { merge }),
    ...(typeof view.updatedAt === "string" ? { activityAt: view.updatedAt } : {}),
    ...(closes.length === 0 ? {} : { closes }),
    ...branchesOf(view),
  }
}

export const branchesOf = (view: Record<string, unknown>): Pick<Fields, "base" | "head"> => ({
  ...(typeof view.baseRefName === "string" && view.baseRefName !== ""
    ? { base: view.baseRefName }
    : {}),
  // A fork's branch is not the clone's branch of that name.
  ...(typeof view.headRefName === "string" &&
  view.headRefName !== "" &&
  view.isCrossRepository !== true
    ? { head: view.headRefName }
    : {}),
})

export const isFinished = (state: PrAnnotationData["state"]) =>
  state === "merged" || state === "closed"

// Checks take a few seconds to appear after a push, so the fast pace holds for a while.
export const PUSH_WINDOW = 5 * 60_000

export const pollEveryFor = (fields: Fields, sincePush = Infinity): number =>
  fields.checks === "pending" || sincePush < PUSH_WINDOW ? POLL_EVERY_WHILE_PENDING : POLL_EVERY
