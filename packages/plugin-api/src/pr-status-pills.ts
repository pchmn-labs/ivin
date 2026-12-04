import type { PrAnnotationData } from "./types.ts"

export interface StatusPill {
  readonly tone: "accent" | "danger" | "muted"
  readonly icon?: "circle-alert" | "git-merge"
  readonly status?: "passed" | "failed" | "running"
  readonly text: string
}

export type PrStatus = {
  readonly [K in "state" | "checks" | "checkCounts" | "review" | "merge"]?:
    | PrAnnotationData[K]
    | undefined
}

const checksPill = (pr: PrStatus): StatusPill | undefined => {
  const counts = pr.checkCounts
  const passed = counts === undefined ? "" : ` · ${counts.passed} passed`
  if (pr.checks === "failing") {
    return {
      tone: "danger",
      status: "failed",
      text: counts === undefined ? "Checks failing" : `${counts.failed} failing${passed}`,
    }
  }
  if (pr.checks === "pending") {
    return {
      tone: "muted",
      status: "running",
      text: counts === undefined ? "Checks running" : `${counts.pending} running${passed}`,
    }
  }
  if (pr.checks === "passing") {
    return {
      tone: "accent",
      status: "passed",
      text: counts === undefined ? "Checks passed" : `${counts.passed} passed`,
    }
  }
  return undefined
}

const mergePill = (pr: PrStatus): StatusPill | undefined => {
  if (pr.merge === "conflict")
    return { tone: "danger", icon: "circle-alert", text: "Has conflicts" }
  if (pr.review === "changes_requested") {
    return { tone: "danger", icon: "circle-alert", text: "Changes requested" }
  }
  if (pr.review === "review_required") return { tone: "muted", text: "Review required" }
  if (pr.merge === "ready") return { tone: "accent", icon: "git-merge", text: "Ready to merge" }
  return undefined
}

// The checks, then what the merge waits on.
export const prStatusPills = (pr: PrStatus): ReadonlyArray<StatusPill> => {
  if (pr.state !== "open" && pr.state !== "draft") return []
  // A draft cannot merge yet, but a conflict is still work to do.
  const merge =
    pr.state === "open" ? mergePill(pr) : pr.merge === "conflict" ? mergePill(pr) : undefined
  return [checksPill(pr), merge].filter((pill) => pill !== undefined)
}
