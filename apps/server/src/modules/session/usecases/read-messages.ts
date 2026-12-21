import { SessionNotFound } from "@ivin/contracts/session"
import type { TranscriptItem } from "@ivin/contracts/transcript"
import { Effect } from "effect"
import { ensureItems } from "../../transcript/usecases/ensure-items.ts"
import { TranscriptStore } from "../../transcript/usecases/transcript-store.ts"
import { reachSession } from "./reach-session.ts"
import { SessionStore } from "./session-store.ts"

// A subagent's messages are left out: they are not the conversation with the session's agent.
export const readMessages = (sessionId: string, fromSessionId: string | undefined, limit: number) =>
  Effect.gen(function* () {
    if (fromSessionId === undefined) {
      if ((yield* (yield* SessionStore).findById(sessionId)) === null) {
        return yield* new SessionNotFound({ sessionId })
      }
    } else {
      yield* reachSession(fromSessionId, sessionId)
    }
    yield* ensureItems(sessionId)
    const items = yield* (yield* TranscriptStore).items(sessionId, "message")
    const messages = items.filter(
      (item): item is Extract<TranscriptItem, { type: "message" }> =>
        item.type === "message" && item.parentToolCallId === undefined,
    )
    return limit <= 0 ? [] : messages.slice(-limit)
  })
