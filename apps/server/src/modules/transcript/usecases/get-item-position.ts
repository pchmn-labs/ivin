import { TranscriptItemNotFound } from "@ivin/contracts/transcript"
import { Effect } from "effect"
import { ensureItems } from "./ensure-items.ts"
import { TranscriptStore } from "./transcript-store.ts"

export const getItemPosition = (sessionId: string, itemId: string) =>
  Effect.gen(function* () {
    yield* ensureItems(sessionId)
    const position = yield* (yield* TranscriptStore).itemPosition(sessionId, itemId)
    if (position === undefined) return yield* new TranscriptItemNotFound({ sessionId, itemId })
    return position
  })
