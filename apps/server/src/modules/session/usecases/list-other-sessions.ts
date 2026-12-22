import { SessionNotFound } from "@ivin/contracts/session"
import { Effect } from "effect"
import { outOfReach } from "../rules/session-reach.ts"
import { SessionStore } from "./session-store.ts"

export const listOtherSessions = (sessionId: string) =>
  Effect.gen(function* () {
    const store = yield* SessionStore
    const from = yield* store.findById(sessionId)
    if (from === null) return yield* new SessionNotFound({ sessionId })
    const sessions = yield* store.listByProject(from.projectPath)
    return sessions.filter((session) => outOfReach(from, session) === null)
  })
