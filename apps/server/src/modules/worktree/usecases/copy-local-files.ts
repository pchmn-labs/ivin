import { Effect } from "effect"
import { Git } from "./git.ts"
import { WorkingFolders } from "./working-folders.ts"

const WORKTREE_INCLUDE_FILE = ".worktreeinclude"

export const copyLocalFiles = (repo: string, worktree: string) =>
  Effect.gen(function* () {
    const git = yield* Git
    const files = yield* WorkingFolders
    const includeFile = `${repo}/${WORKTREE_INCLUDE_FILE}`
    if (!(yield* files.exists(includeFile))) return
    for (const path of yield* git.ignoredFilesMatching(repo, includeFile)) {
      yield* files
        .copyKeepingExisting(`${repo}/${path}`, `${worktree}/${path}`)
        .pipe(
          Effect.catch((error) => Effect.logWarning(`could not copy ${error.path}`, error.cause)),
        )
    }
  }).pipe(
    Effect.catch((error) =>
      Effect.logWarning(`could not list the ignored files of ${repo} to copy`, error),
    ),
  )
