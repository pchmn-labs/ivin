import { Effect, Layer, Stream } from "effect"
import { relativeNames } from "../shared/rules/folder-path.ts"
import { ChangeFeed } from "../modules/file/usecases/change-feed.ts"
import { FolderReader } from "../modules/file/usecases/folder-reader.ts"
import { folderOfNames } from "../modules/file/usecases/repositories.ts"
import { SessionNotFound, WorkingFolderDeleted } from "@ivin/contracts/session"
import { LanguageServerFiles } from "../modules/language-server/usecases/language-server-files.ts"
import type { ProjectStore } from "../modules/project/usecases/project-store.ts"
import { SessionStore } from "../modules/session/usecases/session-store.ts"

// Above this, a batch is sent as plain changes rather than checking each path on disk.
const MAX_PATHS_CHECKED = 500

export const layerLanguageServerFiles = Layer.effect(LanguageServerFiles)(
  Effect.gen(function* () {
    const sessions = yield* SessionStore
    const reader = yield* FolderReader
    const feed = yield* ChangeFeed
    const context = yield* Effect.context<FolderReader | ProjectStore>()
    return {
      locate: (sessionId, path) =>
        Effect.gen(function* () {
          const session = yield* sessions.findById(sessionId)
          if (session === null) return yield* new SessionNotFound({ sessionId })
          const workingFolder = yield* reader.realPath(session.workingFolder)
          if (workingFolder === null) return yield* new WorkingFolderDeleted({ sessionId })
          const names = relativeNames(path)
          const resolved = names === null ? null : yield* folderOfNames(session, names)
          const root = resolved?.root ?? workingFolder
          const joined = [root, ...(resolved?.names ?? names ?? [])].join("/")
          const real = yield* reader.realPath(joined)
          return { file: real ?? joined, root }
        }).pipe(Effect.provideContext(context)),
      changes: (root) =>
        Stream.unwrap(
          Effect.map(feed.subscribe(root), (changes) =>
            changes.pipe(
              Stream.filter((change) => "paths" in change),
              Stream.mapEffect(({ paths }) =>
                Effect.forEach(
                  paths,
                  (path) =>
                    paths.length > MAX_PATHS_CHECKED
                      ? Effect.succeed({ path: `${root}/${path}`, deleted: false })
                      : Effect.map(reader.realPath(`${root}/${path}`), (found) => ({
                          path: `${root}/${path}`,
                          deleted: found === null,
                        })),
                  { concurrency: 16 },
                ),
              ),
            ),
          ),
        ),
    }
  }),
)
