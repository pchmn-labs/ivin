import { Effect } from "effect"
import { envFiles, WORKTREE_INCLUDE_FILE } from "../rules/local-files.ts"
import { Git } from "./git.ts"
import { WorkingFolders } from "./working-folders.ts"

export const copyLocalFiles = (repo: string, worktree: string) =>
  Effect.gen(function* () {
    const git = yield* Git
    const files = yield* WorkingFolders
    const includeFile = `${repo}/${WORKTREE_INCLUDE_FILE}`
    const paths = (yield* files.exists(includeFile))
      ? yield* git.ignoredFilesMatching(repo, includeFile)
      : envFiles(yield* git.ignoredEntries(repo))
    for (const path of paths) {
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
