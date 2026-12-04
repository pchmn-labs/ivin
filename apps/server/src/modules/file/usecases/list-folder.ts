import { FolderNotListed, PathOutsideWorkingFolder } from "@ivin/contracts/file"
import { Effect } from "effect"
import { sessionIn } from "./browsable-folders.ts"
import { Git } from "../../worktree/usecases/git.ts"
import { sortEntries } from "../rules/folder-entries.ts"
import { isWithin, relativeNames } from "../../../shared/rules/folder-path.ts"
import { FolderReader } from "./folder-reader.ts"
import { folderOfNames, projectFoldersOf } from "./repositories.ts"

export const listFolder = (sessionId: string, path: string, browsed?: string) =>
  Effect.gen(function* () {
    const session = yield* sessionIn(sessionId, browsed)
    const names = relativeNames(path)
    if (names === null) return yield* new PathOutsideWorkingFolder({ sessionId, path })
    const reader = yield* FolderReader
    const projectFolders = yield* projectFoldersOf(session)
    if (projectFolders !== null && names.length === 0) {
      return projectFolders.map(({ name }) => ({ name, kind: "folder" as const, ignored: false }))
    }
    const resolved = yield* folderOfNames(session, names)
    if (resolved === null) return yield* new FolderNotListed({ sessionId, path, reason: "missing" })
    const { root } = resolved
    // Resolving the real path catches a symlink that points out of the working folder.
    const folder = yield* reader.realPath([root, ...resolved.names].join("/"))
    if (folder === null) return yield* new FolderNotListed({ sessionId, path, reason: "missing" })
    if (!isWithin(root, folder)) return yield* new PathOutsideWorkingFolder({ sessionId, path })
    const entries = (yield* reader
      .readEntries(folder)
      .pipe(
        Effect.mapError(({ reason }) => new FolderNotListed({ sessionId, path, reason })),
      )).filter((entry) => entry.name !== ".git")
    const ignored = yield* (yield* Git).ignoredNames(
      folder,
      entries.map((entry) => entry.name),
    )
    return sortEntries(entries.map((entry) => ({ ...entry, ignored: ignored.has(entry.name) })))
  })
