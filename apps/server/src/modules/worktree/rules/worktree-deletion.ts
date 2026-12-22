import type { WorktreeKeptReason, WorktreeLoss, WorktreeState } from "@ivin/contracts/worktree"
import { isInside } from "./worktree-removal.ts"

export interface AgreedDeletion {
  readonly path: string
  readonly branch: string | null
  // What the user was told deleting it loses.
  readonly loss: WorktreeLoss
}

// Why the worktree, as it is now, must stay; null when it can go.
export const keptReason = (
  agreed: AgreedDeletion,
  now: Pick<WorktreeState, "use" | "holdsWorktree" | "branch" | "loss">,
): WorktreeKeptReason | null => {
  if (now.use !== null) return { _tag: "inUse", use: now.use }
  if (now.holdsWorktree) return { _tag: "holdsWorktree" }
  if (now.branch !== agreed.branch) return { _tag: "branchChanged" }
  if (
    now.loss.uncommittedFiles > agreed.loss.uncommittedFiles ||
    now.loss.commits > agreed.loss.commits
  )
    return { _tag: "losesMore" }
  return null
}

export const holdsAnother = (path: string, all: readonly string[]) =>
  all.some((other) => other !== path && isInside(other, path))

// A worktree inside another goes first, so that the outer one no longer holds it.
export const innerFirst = <A extends { readonly path: string }>(worktrees: readonly A[]) =>
  worktrees.toSorted((a, b) => b.path.length - a.path.length)
