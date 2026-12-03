import { FILE_EXISTS_LIMIT, type ExistingPath } from "@ivin/contracts/file"
import { SessionNotFound } from "@ivin/contracts/session"
import { Effect } from "effect"
import { SessionStore } from "../../session/usecases/session-store.ts"
import { isWithin, relativeNames } from "../../../shared/rules/folder-path.ts"
import { FileReader } from "./file-reader.ts"
import { FolderReader } from "./folder-reader.ts"
import { folderOfNames } from "./repositories.ts"

export const fileExists = (sessionId: string, paths: ReadonlyArray<string>) =>
  Effect.gen(function* () {
    const session = yield* (yield* SessionStore).findById(sessionId)
    if (session === null) return yield* new SessionNotFound({ sessionId })
    const folders = yield* FolderReader
    const files = yield* FileReader
    const kindOf = (path: string) =>
      Effect.gen(function* () {
        const names = relativeNames(path)
        if (names === null || names.length === 0) return null
        const resolved = yield* folderOfNames(session, names)
        if (resolved === null || resolved.names.length === 0) return null
        // The real path catches a symlink that points out of the working folder.
        const real = yield* folders.realPath([resolved.root, ...resolved.names].join("/"))
        if (real === null || !isWithin(resolved.root, real)) return null
        const isFile = yield* files.size(real).pipe(
          Effect.map(() => true),
          Effect.orElseSucceed(() => false),
        )
        if (isFile) return "file" as const
        return yield* folders.readEntries(real).pipe(
          Effect.map(() => "folder" as const),
          Effect.orElseSucceed(() => null),
        )
      })
    const asked = paths.slice(0, FILE_EXISTS_LIMIT)
    const kinds = yield* Effect.forEach(asked, kindOf, { concurrency: 8 })
    return asked.flatMap((path, index): ReadonlyArray<ExistingPath> => {
      const kind = kinds[index]
      return kind ? [{ path, kind }] : []
    })
  })
