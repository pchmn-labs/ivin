import { Effect } from "effect"
import { withToolKind } from "../rules/with-tool-kind.ts"
import { sessionTools } from "./session-tools.ts"
import { TranscriptStore } from "./transcript-store.ts"

export const getEvent = (eventId: string) =>
  Effect.gen(function* () {
    const event = yield* (yield* TranscriptStore).event(eventId)
    if (event === undefined) return null
    return withToolKind(event, (yield* sessionTools(event.sessionId)).toolKind)
  })
