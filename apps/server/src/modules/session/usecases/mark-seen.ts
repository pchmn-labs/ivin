import { SessionNotFound } from "@ivin/contracts/session"
import { DateTime, Effect } from "effect"
import { SessionFeed } from "./session-feed.ts"
import { SessionStore } from "./session-store.ts"

export const markSeen = (sessionId: string) =>
  Effect.gen(function* () {
    const store = yield* SessionStore
    if ((yield* store.findById(sessionId)) === null) {
      return yield* new SessionNotFound({ sessionId })
    }
    if (yield* store.markSeen(sessionId, yield* DateTime.now)) {
      yield* (yield* SessionFeed).publish(sessionId)
    }
  })
