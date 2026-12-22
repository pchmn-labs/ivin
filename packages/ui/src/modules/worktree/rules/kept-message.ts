import type { WorktreeKeptReason, WorktreeLoss, WorktreeState } from "@ivin/contracts/worktree"
import { lossParts, nameOf, plural } from "./worktree-row.ts"

// `failed`: the server gave no answer for it.
export type KeptReason = WorktreeKeptReason | { readonly _tag: "failed" }

export interface KeptMessage {
  // On the row.
  readonly short: string
  // In the detail.
  readonly full: string
  readonly gitMessage: string | null
}

const IN_USE = {
  agent: ["an agent runs in it", "An agent started running in it"],
  tab: ["its session has a tab", "Its session's tab was opened"],
  terminal: ["a terminal is open in it", "A terminal was opened in it"],
} as const

const more = (agreed: WorktreeLoss, now: WorktreeLoss) => {
  const files = now.uncommittedFiles - agreed.uncommittedFiles
  const commits = now.commits - agreed.commits
  return [
    ...(files > 0 ? [plural(files, "more uncommitted file")] : []),
    ...(commits > 0 ? [plural(commits, "more commit") + " to lose"] : []),
  ].join(", ")
}

export const keptMessage = (
  reason: KeptReason,
  agreed: WorktreeLoss,
  now: WorktreeState,
): KeptMessage => {
  const say = (short: string, full: string, gitMessage: string | null = null) => ({
    short,
    full,
    gitMessage,
  })
  switch (reason._tag) {
    case "inUse": {
      const [short, full] = IN_USE[reason.use]
      return say(`Kept: ${short}`, `${full} after this list was read. Close it, then refresh.`)
    }
    case "losesMore":
      return say(
        `Kept: ${more(agreed, now.loss)}`,
        `It changed after this list was read. Deleting it now loses ${lossParts(now.loss).join(" and ")}.`,
      )
    case "changed":
      return say(
        "Kept: its changes are not the same",
        `Its files or commits changed after this list was read. Deleting it now loses ${lossParts(now.loss).join(" and ")}.`,
      )
    case "branchChanged":
      return say(
        "Kept: its branch changed",
        now.repositories !== undefined
          ? "One of its repositories is on another branch. Delete it again to delete that branch with it."
          : `It is now on ${nameOf(now)}. Delete it again to delete that branch with it.`,
      )
    case "holdsSubmodules":
      return say(
        "Kept: it holds submodules",
        "Deleting it would also delete the commits made in its submodules, which ivin does not check.",
      )
    case "locked":
      return say(
        "Not deleted: the worktree is locked",
        "Git does not delete a locked worktree. Run git worktree unlock on it, then delete it again.",
        reason.lockReason || null,
      )
    case "holdsWorktree":
      return say(
        "Kept: another worktree is inside it",
        "Deleting its folder would delete the worktree inside it. Delete that one first.",
      )
    case "unread":
      return say(
        "Kept: git could not read it",
        "Git could not read this worktree, so what deleting it loses is unknown. Refresh to read it again.",
      )
    case "refused":
      return reason.deletedWorktrees.length > 0
        ? say(
            "Partly deleted: git refused",
            `Its ${reason.deletedWorktrees.join(" and ")} ${reason.deletedWorktrees.length === 1 ? "worktree is" : "worktrees are"} deleted, then git refused. Fix what git reports, then delete it again.`,
            reason.gitMessage,
          )
        : say(
            "Not deleted: git refused",
            "Git refused to delete it. Fix what git reports, then delete it again.",
            reason.gitMessage,
          )
    case "failed":
      return say(
        "Not deleted: ivin did not finish",
        "ivin stopped before deleting it. Delete it again.",
      )
  }
}
