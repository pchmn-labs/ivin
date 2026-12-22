import type { Session } from "@ivin/contracts/session"
import type { Harnesses } from "@ivin/harness"
import { Context, Duration, Effect, FiberSet, Layer, Schedule, Semaphore } from "effect"
import { logFailure } from "../../log/usecases/log-error.ts"
import { ProjectStore } from "../../project/usecases/project-store.ts"
import type { WorkingFolderRoot } from "../../project/usecases/working-folder-root.ts"
import type { CurrentSettings } from "../../setting/usecases/current-settings.ts"
import { WorkingFolders } from "../../worktree/usecases/working-folders.ts"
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
    // Checks every known project, one at a time, reusing a fetch of origin younger than `fetchReuse`.
    readonly checkAllProjects: (fetchReuse: Duration.Input) => Effect.Effect<void>
    // Never returns: run it forked, once the window is shown.
    readonly checkRegularly: (options: {
      readonly firstAfter: Duration.Input
      readonly every: Duration.Input
    }) => Effect.Effect<never>
    // Runs `effect` while no cleanup judges or removes a worktree.
    readonly exclusively: <A, E, R>(effect: Effect.Effect<A, E, R>) => Effect.Effect<A, E, R>
    // Waits for the cleanups started so far.
    readonly settled: Effect.Effect<void>
  }
>()("ivin/server/WorktreeCleanup") {}

export const layerWorktreeCleanup = Layer.effect(WorktreeCleanup)(
  Effect.gen(function* () {
    const context = yield* Effect.context<
      | CurrentSettings
      | Git
      | Harnesses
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
    const checkAllProjects = (fetchReuse: Duration.Input) =>
      Effect.gen(function* () {
        const scope = {
          kind: "everySession",
          fetchReuseMs: Duration.toMillis(fetchReuse),
        } as const
        const folders = yield* WorkingFolders
        for (const projectPath of yield* (yield* ProjectStore).listKnown) {
          if (!(yield* folders.exists(projectPath))) continue
          yield* passes
            .withPermits(1)(removeMergedWorktrees(projectPath, [], [], scope))
            .pipe(Effect.catchCause((cause) => logFailure("worktree cleanup", cause)))
        }
      }).pipe(Effect.provideContext(context))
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
      checkAllProjects,
      checkRegularly: ({ firstAfter, every }) =>
        Effect.sleep(firstAfter).pipe(
          // A fetch from half an interval ago is recent enough; a tab closing fetches anew.
          Effect.andThen(
            checkAllProjects(Duration.toMillis(every) / 2).pipe(
              Effect.repeat(Schedule.spaced(every)),
            ),
          ),
          Effect.andThen(Effect.never),
        ),
      exclusively: passes.withPermits(1),
      settled: FiberSet.awaitEmpty(fibers),
    }
  }),
)
