import { SessionNotFound } from "@ivin/contracts/session"
import { Effect } from "effect"
import { shortenEvent } from "../rules/shorten-tool-call.ts"
import { withToolKind } from "../rules/with-tool-kind.ts"
import { sessionTools } from "./session-tools.ts"
import { type EventPageRequest, TranscriptStore } from "./transcript-store.ts"

export const MAX_EVENTS_PER_PAGE = 100

export const listEvents = (sessionId: string, { type, after, limit }: EventPageRequest) =>
  Effect.gen(function* () {
    const store = yield* TranscriptStore
    if ((yield* store.harnessOf(sessionId)) === null)
      return yield* new SessionNotFound({ sessionId })
    const { toolKind } = yield* sessionTools(sessionId)
    const { events, next } = yield* store.eventsPage(sessionId, {
      type,
      after,
      limit: Math.min(limit ?? MAX_EVENTS_PER_PAGE, MAX_EVENTS_PER_PAGE),
    })
    return { events: events.map((event) => withToolKind(shortenEvent(event), toolKind)), next }
  })
