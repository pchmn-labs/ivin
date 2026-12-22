import { SessionNotFound, SessionOutOfReach } from "@ivin/contracts/session"
import { Effect } from "effect"
import { outOfReach } from "../rules/session-reach.ts"
import { SessionStore } from "./session-store.ts"

// The session `fromSessionId`'s agent reads or sends to, and its own.
export const reachSession = (fromSessionId: string, sessionId: string) =>
  Effect.gen(function* () {
    const store = yield* SessionStore
    const from = yield* store.findById(fromSessionId)
    if (from === null) return yield* new SessionNotFound({ sessionId: fromSessionId })
    const to = yield* store.findById(sessionId)
    if (to === null) return yield* new SessionNotFound({ sessionId })
    const reason = outOfReach(from, to)
    if (reason !== null) return yield* new SessionOutOfReach({ sessionId, reason })
    return { from, to }
  })
