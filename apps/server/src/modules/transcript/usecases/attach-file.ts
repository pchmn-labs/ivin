import { Effect } from "effect"
import { AttachedFileStore } from "./attached-file-store.ts"

export const attachFile = (sessionId: string, path: string) =>
  Effect.gen(function* () {
    return yield* (yield* AttachedFileStore).copy(sessionId, path)
  })
