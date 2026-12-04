import { Effect } from "effect"
import { FileEntries } from "./file-entries.ts"
import { entryRefused, resolveEntry } from "./resolve-entry.ts"

export const createFile = (sessionId: string, path: string, folder?: string) =>
  Effect.gen(function* () {
    const { entry } = yield* resolveEntry(sessionId, path, folder)
    yield* (yield* FileEntries)
      .createFile(entry)
      .pipe(Effect.mapError(entryRefused(sessionId, path)))
  })
