import { Effect } from "effect"
import { FileEntries } from "./file-entries.ts"
import { entryRefused, resolveTransfer } from "./resolve-entry.ts"

export const moveEntry = (sessionId: string, from: string, to: string) =>
  Effect.gen(function* () {
    const { source, target } = yield* resolveTransfer(sessionId, from, to)
    yield* (yield* FileEntries)
      .move(source, target)
      .pipe(Effect.mapError(entryRefused(sessionId, to)))
  })
