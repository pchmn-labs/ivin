import { Effect } from "effect"
import { FileEntries } from "./file-entries.ts"
import { entryRefused, resolveEntry } from "./resolve-entry.ts"

export const createFolder = (sessionId: string, path: string, folder?: string) =>
  Effect.gen(function* () {
    const { entry } = yield* resolveEntry(sessionId, path, folder)
    yield* (yield* FileEntries)
      .createFolder(entry)
      .pipe(Effect.mapError(entryRefused(sessionId, path)))
  })
