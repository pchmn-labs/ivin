import type { WorktreeStates } from "@ivin/contracts/worktree"
import { DateTime, Effect, Stream } from "effect"
import { logError } from "../../log/usecases/log-error.ts"
import { Git } from "../../worktree/usecases/git.ts"
import { OriginFetch } from "../../worktree/usecases/origin-fetch.ts"
import { basesOf, deletableFolders, readWorktreeState } from "./read-worktree-state.ts"
import { sessionActivities } from "./session-activities.ts"

// Each one runs about ten git commands.
const READ_AT_ONCE = 4

const readStates = (projectPath: string, fetch: WorktreeStates["fetch"]) =>
  Effect.gen(function* () {
    const folders = yield* deletableFolders(projectPath)
    const bases = yield* basesOf(folders.flatMap((f) => f.worktrees.map((w) => w.repository)))
    const activities = yield* sessionActivities()
    const worktrees = yield* Effect.forEach(
      folders,
      (folder) =>
        readWorktreeState(folder, bases, activities).pipe(
          Effect.map(({ state }) => state),
          Effect.catch((error) =>
            logError(`read the worktree ${folder.path}`, error).pipe(
              Effect.as({ path: folder.path, branch: folder.branch, unread: true as const }),
            ),
          ),
        ),
      { concurrency: READ_AT_ONCE },
    )
    return { worktrees, fetch, readAt: yield* DateTime.now }
  })

const repositoriesWithOrigin = (projectPath: string) =>
  Effect.gen(function* () {
    const git = yield* Git
    const folders = yield* deletableFolders(projectPath)
    return yield* Effect.filter(
      [...new Set(folders.flatMap((f) => f.worktrees.map((w) => w.repository)))],
      (repository) => git.hasRemote(repository, "origin").pipe(Effect.orElseSucceed(() => false)),
    )
  })

const fetchAll = (repositories: readonly string[]) =>
  Effect.gen(function* () {
    const origin = yield* OriginFetch
    const fetched = yield* Effect.forEach(
      repositories,
      (repository) =>
        origin.fetch(repository, { reuseMs: 0, afterFailure: "retry" }).pipe(
          Effect.as(true),
          Effect.catch((error) => logError("fetch origin", error).pipe(Effect.as(false))),
        ),
      { concurrency: "unbounded" },
    )
    return fetched.every(Boolean) ? ("done" as const) : ("failed" as const)
  })

export const listWorktreeStates = (projectPath: string) =>
  Stream.unwrap(
    Effect.gen(function* () {
      const repositories = yield* repositoriesWithOrigin(projectPath)
      if (repositories.length === 0) return Stream.fromEffect(readStates(projectPath, "done"))
      const fetched = fetchAll(repositories).pipe(
        Effect.flatMap((fetch) => readStates(projectPath, fetch)),
      )
      return Stream.fromEffect(readStates(projectPath, "fetching")).pipe(
        Stream.concat(Stream.fromEffect(fetched)),
      )
    }),
  )
