import {
  InvalidSearchPattern,
  TEXT_SEARCH_LIMIT,
  type TextSearchProgress,
  type TextSearchQuery,
} from "@ivin/contracts/file"
import { SessionNotFound, WorkingFolderDeleted } from "@ivin/contracts/session"
import { Effect, Stream } from "effect"
import { SessionStore } from "../../session/usecases/session-store.ts"
import { isInvalidPattern } from "../../worktree/rules/grep-output.ts"
import { Git, type GitError } from "../../worktree/usecases/git.ts"
import {
  collectMatches,
  finishCollecting,
  NOTHING_COLLECTED,
  searchPathspecs,
} from "../rules/text-search.ts"
import { FolderReader } from "./folder-reader.ts"
import { gitFailed } from "./git-failed.ts"
import { prefixed, projectFoldersOf, type Repository, repositoriesIn } from "./repositories.ts"

const NOTHING_FOUND: TextSearchProgress = { kind: "done", limited: false }

export const searchText = (sessionId: string, query: TextSearchQuery) =>
  Stream.unwrap(
    Effect.gen(function* () {
      const session = yield* (yield* SessionStore).findById(sessionId)
      if (session === null) return yield* new SessionNotFound({ sessionId })
      const reader = yield* FolderReader
      const root = yield* reader.realPath(session.workingFolder)
      if (root === null && (yield* projectFoldersOf(session)) === null)
        return yield* new WorkingFolderDeleted({ sessionId })
      if (query.text === "") return Stream.make(NOTHING_FOUND)
      const folders = yield* searchedFolders(session, root)
      const git = yield* Git
      const failed = (error: GitError) =>
        query.regex && isInvalidPattern(error.message)
          ? new InvalidSearchPattern({ sessionId, gitMessage: error.message })
          : gitFailed(sessionId)(error)
      const searches = folders.flatMap(({ repository, folder }) => {
        const pathspecs = searchPathspecs(query.include, query.exclude, repository?.name ?? null)
        if (pathspecs === null) return []
        const request = {
          pattern: query.text,
          matchCase: query.matchCase,
          wholeWord: query.wholeWord,
          regex: query.regex,
          pathspecs,
          ignored: query.ignored,
        }
        return [
          Stream.unwrap(git.grep(folder, request)).pipe(
            Stream.map((batch) =>
              repository === null
                ? batch
                : batch.map((match) => ({ ...match, path: prefixed(repository, match.path) })),
            ),
          ),
        ]
      })
      // Not `mapAccum`'s `onHalt`, which also runs when git fails.
      let collected = NOTHING_COLLECTED
      return Stream.fromIterable(searches).pipe(
        Stream.flatten(),
        Stream.mapError(failed),
        Stream.map((batch) => {
          const [next, progress] = collectMatches(collected, batch, TEXT_SEARCH_LIMIT)
          collected = next
          return progress
        }),
        Stream.flattenIterable,
        // Ending here stops git once the limit is reached.
        Stream.takeUntil((progress) => progress.kind === "done"),
        Stream.concat(Stream.suspend(() => Stream.fromIterable(finishCollecting(collected)))),
      )
    }),
  )

const searchedFolders = (session: Parameters<typeof projectFoldersOf>[0], root: string | null) =>
  Effect.gen(function* () {
    const reader = yield* FolderReader
    const projectFolders = yield* projectFoldersOf(session)
    if (projectFolders !== null) {
      const found: Array<{ repository: Repository; folder: string }> = []
      for (const repository of projectFolders) {
        const folder = yield* reader.realPath(repository.folder)
        if (folder !== null) found.push({ repository, folder })
      }
      return found
    }
    if (root === null) return []
    const repositories = yield* repositoriesIn(session, root)
    return repositories === null
      ? [{ repository: null, folder: root }]
      : repositories.map((repository) => ({ repository, folder: repository.folder }))
  })
