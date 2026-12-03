import { FolderNotListed } from "@ivin/contracts/file"
import { SessionNotFound } from "@ivin/contracts/session"
import { Effect } from "effect"
import { ProjectStore } from "../../project/usecases/project-store.ts"
import { SessionStore } from "../../session/usecases/session-store.ts"
import { resolveFrom } from "../../../shared/rules/folder-path.ts"
import { sortEntries } from "../rules/folder-entries.ts"
import { FolderReader } from "./folder-reader.ts"

export const listOutsideFolder = (sessionId: string, path: string) =>
  Effect.gen(function* () {
    const session = yield* (yield* SessionStore).findById(sessionId)
    if (session === null) return yield* new SessionNotFound({ sessionId })
    const projectFolders = yield* (yield* ProjectStore).folders(session.projectPath)
    const base = projectFolders?.[0]
    if (base === undefined || path.includes("\0"))
      return yield* new FolderNotListed({ sessionId, path, reason: "missing" })
    const folder = resolveFrom(base, path)
    const entries = (yield* (yield* FolderReader)
      .readEntries(folder)
      .pipe(
        Effect.mapError(({ reason }) => new FolderNotListed({ sessionId, path, reason })),
      )).filter((entry) => entry.name !== ".git")
    return {
      folder,
      entries: sortEntries(entries.map((entry) => ({ ...entry, ignored: false }))),
    }
  })
