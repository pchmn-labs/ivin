import { Effect } from "effect"
import { sessionTools } from "./session-tools.ts"
import { ITEMS_VERSION, replay } from "../rules/derive-items.ts"
import { TranscriptStore } from "./transcript-store.ts"

export const ensureItems = (sessionId: string) =>
  Effect.gen(function* () {
    const store = yield* TranscriptStore
    const tools = yield* sessionTools(sessionId)
    yield* store.ensureItems(sessionId, ITEMS_VERSION, (events) => {
      const { items, state } = replay(events, tools)
      return { items, openMessageId: state.openMessage?.id ?? null }
    })
  })
