import { EntryNotChanged } from "@ivin/contracts/file"
import { Effect } from "effect"
import { type EntryUnchanged, FileEntries } from "./file-entries.ts"
import { resolveEntry } from "./resolve-entry.ts"

const refused = (sessionId: string, path: string) => (error: EntryUnchanged) =>
  new EntryNotChanged({ sessionId, path, reason: error.reason })

export const createFile = (sessionId: string, path: string) =>
  Effect.gen(function* () {
    const { entry } = yield* resolveEntry(sessionId, path)
    yield* (yield* FileEntries).createFile(entry).pipe(Effect.mapError(refused(sessionId, path)))
  })

export const createFolder = (sessionId: string, path: string) =>
  Effect.gen(function* () {
    const { entry } = yield* resolveEntry(sessionId, path)
    yield* (yield* FileEntries).createFolder(entry).pipe(Effect.mapError(refused(sessionId, path)))
  })

const transfer = (action: "move" | "copy") => (sessionId: string, from: string, to: string) =>
  Effect.gen(function* () {
    const source = (yield* resolveEntry(sessionId, from)).entry
    const target = (yield* resolveEntry(sessionId, to)).entry
    if (target.startsWith(`${source}/`))
      return yield* new EntryNotChanged({ sessionId, path: to, reason: "into_itself" })
    yield* (yield* FileEntries)
      [action](source, target)
      .pipe(Effect.mapError(refused(sessionId, to)))
  })

export const moveEntry = transfer("move")
export const copyEntry = transfer("copy")
