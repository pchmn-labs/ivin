import { Effect } from "effect"
import type { WorkingFolderWorktree } from "../rules/workspace-folder.ts"
import { Git } from "./git.ts"

// Asked before any is removed, so that a working folder is not left with half its worktrees.
export const lockReasonOf = (worktrees: readonly WorkingFolderWorktree[]) =>
  Effect.gen(function* () {
    const git = yield* Git
    for (const { repository, path } of worktrees) {
      const entries = yield* git.listWorktrees(repository)
      const reason = entries.find((entry) => entry.path === path)?.lockReason ?? null
      if (reason !== null) return reason
    }
    return null
  })
