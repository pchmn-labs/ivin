import { Effect } from "effect"
import { sessionToolKind } from "./session-tool-kind.ts"
import { ITEMS_VERSION, replay } from "../rules/derive-items.ts"
import { TranscriptStore } from "./transcript-store.ts"

export const ensureItems = (sessionId: string) =>
  Effect.gen(function* () {
    const store = yield* TranscriptStore
    const toolKind = yield* sessionToolKind(sessionId)
    yield* store.ensureItems(sessionId, ITEMS_VERSION, (events) => {
      const { items, state } = replay(events, toolKind)
      return { items, openMessageId: state.openMessage?.id ?? null }
    })
  })
