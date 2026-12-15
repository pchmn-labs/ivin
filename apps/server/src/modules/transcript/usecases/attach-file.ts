import { Effect } from "effect"
import { SessionStore } from "../../session/usecases/session-store.ts"
import { AttachedFileStore } from "./attached-file-store.ts"

export const attachFile = (sessionId: string, path: string) =>
  Effect.gen(function* () {
    const store = yield* AttachedFileStore
    const copied = yield* store.copy(sessionId, path)
    // A deletion of the session during the copy would leave the copy behind.
    if ((yield* (yield* SessionStore).findById(sessionId)) === null) {
      yield* store.removeSession(sessionId)
      return yield* Effect.die(new Error(`Session ${sessionId} was deleted during the copy`))
    }
    return copied
  })
