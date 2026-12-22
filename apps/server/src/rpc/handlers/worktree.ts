import { WorktreeRpcs } from "@ivin/contracts/worktree"
import { Effect, Layer } from "effect"
import { deleteWorktrees } from "../../modules/session/usecases/delete-worktrees.ts"
import { listWorktreeStates } from "../../modules/session/usecases/list-worktree-states.ts"
import { layerFsWorkingFolders } from "../../modules/worktree/adapters/fs-working-folders.ts"
import { layerGitCli } from "../../modules/worktree/adapters/git-cli.ts"
import { checkoutStatus } from "../../modules/worktree/usecases/checkout-status.ts"
import { listBranches } from "../../modules/worktree/usecases/list-branches.ts"
import { listWorktrees } from "../../modules/worktree/usecases/list-worktrees.ts"
import { newWorktreeBase } from "../../modules/worktree/usecases/new-worktree-base.ts"
import { layerOriginFetch } from "../../modules/worktree/usecases/origin-fetch.ts"
import { logFailures } from "./log-failures.ts"

export const layerWorktreeAdapters = Layer.mergeAll(layerGitCli, layerFsWorkingFolders)

export const layerWorktreeServices = layerOriginFetch.pipe(
  Layer.provideMerge(layerWorktreeAdapters),
)

export const worktreeHandlers = WorktreeRpcs.toLayer(
  logFailures(
    WorktreeRpcs.of({
      "worktree.list": ({ projectPath }) => listWorktrees(projectPath),
      "worktree.newBase": ({ projectPath }) =>
        newWorktreeBase(projectPath).pipe(
          // Git fails outside a repository, where no worktree can start.
          Effect.orElseSucceed(() => null),
        ),
      "worktree.checkoutStatus": ({ projectPath }) =>
        checkoutStatus(projectPath).pipe(
          Effect.tapError((error) =>
            Effect.logWarning(`could not read the checkout of ${projectPath}`, error),
          ),
          // Git fails outside a repository, where there is nothing to switch or pull.
          Effect.orElseSucceed(() => null),
        ),
      "worktree.listBranches": ({ projectPath }) => listBranches(projectPath),
      "worktree.listStates": ({ projectPath }) => listWorktreeStates(projectPath),
      "worktree.delete": ({ projectPath, worktrees }) => deleteWorktrees(projectPath, worktrees),
    }),
  ),
)
