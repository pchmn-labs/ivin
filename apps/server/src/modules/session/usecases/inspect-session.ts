import { SessionNotFound } from "@ivin/contracts/session"
import type { TranscriptEvent, TranscriptItem } from "@ivin/contracts/transcript"
import { Harnesses } from "@ivin/harness"
import { Effect } from "effect"
import { ensureItems } from "../../transcript/usecases/ensure-items.ts"
import { TranscriptStore } from "../../transcript/usecases/transcript-store.ts"
import { SessionRecordings } from "./session-recordings.ts"
import { SessionStore } from "./session-store.ts"

export const inspectSession = (
  sessionId: string,
  read: "events" | "items" | undefined,
  type: string | undefined,
) =>
  Effect.gen(function* () {
    const session = yield* (yield* SessionStore).findById(sessionId)
    if (!session) return yield* new SessionNotFound({ sessionId })
    const provider = (yield* Harnesses).of(session.harness)
    const transcript = yield* TranscriptStore
    // An unknown type matches nothing, as the store filters on it.
    const filter = type ?? null
    if (read === "items") yield* ensureItems(sessionId)
    return {
      session,
      recording: yield* (yield* SessionRecordings).find(sessionId),
      providerFiles:
        provider === null || session.providerSessionId === null
          ? []
          : yield* provider.providerFiles(session.providerSessionId),
      events:
        read === "events"
          ? yield* transcript.events(sessionId, filter as TranscriptEvent["type"] | null)
          : null,
      items:
        read === "items"
          ? yield* transcript.items(sessionId, filter as TranscriptItem["type"] | null)
          : null,
    }
  })
