import { Effect } from "effect"
import { userMessageEntries } from "../rules/user-message-entries.ts"
import { ensureItems } from "./ensure-items.ts"
import { TranscriptStore } from "./transcript-store.ts"

export const listUserMessages = (sessionId: string) =>
  Effect.gen(function* () {
    yield* ensureItems(sessionId)
    return userMessageEntries(yield* (yield* TranscriptStore).messageItems(sessionId))
  })
