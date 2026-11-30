import type { Session } from "@ivin/contracts/session"
import { Context, Effect, FiberSet, Layer, Semaphore } from "effect"
import { logFailure } from "../../log/usecases/log-error.ts"
import type { ProjectStore } from "../../project/usecases/project-store.ts"
import type { WorkingFolderRoot } from "../../project/usecases/working-folder-root.ts"
import type { CurrentSettings } from "../../setting/usecases/current-settings.ts"
import type { WorkingFolders } from "../../worktree/usecases/working-folders.ts"
import type { Git } from "../../worktree/usecases/git.ts"
import type { OpenTerminals } from "../../worktree/usecases/open-terminals.ts"
import type { OriginFetch } from "../../worktree/usecases/origin-fetch.ts"
import { removeMergedWorktrees } from "./remove-merged-worktrees.ts"
import type { SessionFeed } from "./session-feed.ts"
import type { SessionRuns } from "./session-runs.ts"
import type { SessionStore } from "./session-store.ts"
import type { SessionTabs } from "./session-tabs.ts"

export class WorktreeCleanup extends Context.Service<
  WorktreeCleanup,
  {
    // Returns at once: a fetch of origin must not hold the tab's closing.
    readonly afterTabsClosed: (
      projectPath: string,
      sessionIds: readonly string[],
      deletedSessions?: readonly Session[],
    ) => Effect.Effect<void>
    // Waits for the cleanups started so far.
    readonly settled: Effect.Effect<void>
  }
>()("ivin/server/WorktreeCleanup") {}

export const layerWorktreeCleanup = Layer.effect(WorktreeCleanup)(
  Effect.gen(function* () {
    const context = yield* Effect.context<
      | CurrentSettings
      | Git
      | ProjectStore
      | WorkingFolderRoot
      | WorkingFolders
      | OpenTerminals
      | OriginFetch
      | SessionFeed
      | SessionRuns
      | SessionStore
      | SessionTabs
    >()
    const fibers = yield* FiberSet.make()
    // One pass at a time, so two never judge the same worktree.
    const passes = yield* Semaphore.make(1)
    return {
      afterTabsClosed: (projectPath, sessionIds, deletedSessions = []) =>
        FiberSet.run(
          fibers,
          passes
            .withPermits(1)(removeMergedWorktrees(projectPath, sessionIds, deletedSessions))
            .pipe(
              Effect.catchCause((cause) => logFailure("worktree cleanup", cause)),
              Effect.provideContext(context),
            ),
        ).pipe(Effect.asVoid),
      settled: FiberSet.awaitEmpty(fibers),
    }
  }),
)
