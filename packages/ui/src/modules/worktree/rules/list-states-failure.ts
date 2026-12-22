import type { WorktreeGitFailed } from "@ivin/contracts/worktree"
import { errorTag } from "../../../shared/rules/error-tag.ts"

export const listStatesFailure = (error: unknown) =>
  errorTag(error) === "WorktreeGitFailed"
    ? {
        text: "ivin could not list this project's worktrees. Fix what git reports, then retry.",
        gitMessage: (error as WorktreeGitFailed).gitMessage,
      }
    : { text: "ivin could not list this project's worktrees.", gitMessage: null }
