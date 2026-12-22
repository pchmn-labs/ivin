import {
  FILE_LIST_LIMIT,
  type FileList,
  type FileListed,
  type FileListUnchanged,
} from "@ivin/contracts/file"
import { WorkingFolderDeleted } from "@ivin/contracts/session"
import { Data, Effect } from "effect"
import { sessionIn } from "./session-in.ts"
import { ChangeFeed } from "./change-feed.ts"
import { limitFiles } from "../rules/file-list.ts"
import { listKey } from "../rules/remembered-lists.ts"
import { FolderReader } from "./folder-reader.ts"
import { prefixed, projectFoldersOf, repositoriesIn, type Repository } from "./repositories.ts"
import { gitFailed } from "./git-failed.ts"

// A folder that could not be read: its list is sent, but neither remembered nor given a generation.
class IncompleteList extends Data.TaggedError("IncompleteList")<{ readonly list: FileList }> {}

interface Source {
  readonly folder: string
  readonly repository: Repository | null
  // Outside a repository: walk the folder, or list nothing.
  readonly walk: boolean
}

export const listFiles = (sessionId: string, folder?: string, held?: string) =>
  Effect.gen(function* () {
    const session = yield* sessionIn(sessionId, folder)
    const reader = yield* FolderReader
    const feed = yield* ChangeFeed
    const projectFolders = yield* projectFoldersOf(session)
    let sources: ReadonlyArray<Source>
    if (projectFolders !== null) {
      sources = projectFolders.map((repository) => ({
        folder: repository.folder,
        repository,
        walk: true,
      }))
    } else {
      const root = yield* reader.realPath(session.workingFolder)
      if (root === null) return yield* new WorkingFolderDeleted({ sessionId })
      const repositories = yield* repositoriesIn(session, root)
      sources =
        repositories === null
          ? [{ folder: root, repository: null, walk: true }]
          : repositories.map((repository) => ({
              folder: repository.folder,
              repository,
              walk: false,
            }))
    }

    const generations = yield* Effect.forEach(sources, (source) => feed.generationOf(source.folder))
    const generation = generations.every((each) => each !== null)
      ? JSON.stringify(
          sources.map((source, at) => [source.folder, source.repository?.name, generations[at]]),
        )
      : null
    if (generation !== null && generation === held)
      return { _tag: "unchanged" } satisfies FileListUnchanged

    return yield* feed
      .remember(
        listKey(sessionId, folder),
        generation,
        sources.map((source) => source.folder),
        Effect.gen(function* () {
          const lists: ReadonlyArray<string>[] = []
          let complete = true
          for (const source of sources) {
            const listed = yield* filesIn(sessionId, source)
            if ("incomplete" in listed) complete = false
            const paths = "incomplete" in listed ? listed.incomplete : listed
            const { repository } = source
            lists.push(
              repository === null ? paths : paths.map((path) => prefixed(repository, path)),
            )
          }
          // One list is passed as it is, so a sorted one is held once.
          const list = limitFiles(lists.length === 1 ? lists[0]! : lists.flat(), FILE_LIST_LIMIT)
          return complete ? list : yield* new IncompleteList({ list })
        }),
      )
      .pipe(
        Effect.map((list): FileListed => ({
          _tag: "listed",
          ...list,
          ...(generation !== null && { generation }),
        })),
        Effect.catchTag("IncompleteList", ({ list }) =>
          Effect.succeed<FileListed>({ _tag: "listed", ...list }),
        ),
      )
  })

const filesIn = (sessionId: string, { folder, walk }: Source) =>
  Effect.gen(function* () {
    const tracked = yield* (yield* ChangeFeed)
      .listFiles(folder)
      .pipe(Effect.mapError(gitFailed(sessionId)))
    if (tracked !== null) return tracked
    if (!walk) return []
    const walked = yield* (yield* FolderReader)
      .walkFiles(folder, FILE_LIST_LIMIT)
      .pipe(Effect.orElseSucceed(() => null))
    return walked?.complete === true ? walked.files : { incomplete: walked?.files ?? [] }
  })
