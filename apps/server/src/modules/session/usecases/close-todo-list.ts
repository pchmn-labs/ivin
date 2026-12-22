import { SessionNotFound } from "@ivin/contracts/session"
import { Effect } from "effect"
import { SessionRuns } from "./session-runs.ts"
import { SessionStore } from "./session-store.ts"

export const closeTodoList = (sessionId: string, toolCallId: string) =>
  Effect.gen(function* () {
    const session = yield* (yield* SessionStore).findById(sessionId)
    if (!session) return yield* new SessionNotFound({ sessionId })
    yield* (yield* SessionRuns).record(session, {
      type: "todo_list_closed",
      toolCallId,
      raw: null,
    })
  })
