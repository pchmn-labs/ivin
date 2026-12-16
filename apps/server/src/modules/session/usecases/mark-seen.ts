import { SessionNotFound } from "@ivin/contracts/session"
import { Effect } from "effect"
import type { Session } from "@ivin/contracts/session"
import { SessionFeed } from "./session-feed.ts"
import { SessionStore } from "./session-store.ts"

export const markSeen = (sessionId: string, statusChangedAt: Session["statusChangedAt"]) =>
  Effect.gen(function* () {
    const store = yield* SessionStore
    if ((yield* store.findById(sessionId)) === null) {
      return yield* new SessionNotFound({ sessionId })
    }
    if (yield* store.markSeen(sessionId, statusChangedAt)) {
      yield* (yield* SessionFeed).publish(sessionId)
    }
  })
