import { sessionMessageOf } from "@ivin/contracts/session-message"
import { Effect } from "effect"
import { ensureItems } from "./ensure-items.ts"
import { TranscriptStore } from "./transcript-store.ts"

export const listSessionMessages = (sessionId: string, peerId: string) =>
  Effect.gen(function* () {
    yield* ensureItems(sessionId)
    const store = yield* TranscriptStore
    const items = yield* store.itemsNaming(sessionId, peerId)
    return items
      .flatMap((item) => sessionMessageOf(item) ?? [])
      .filter((message) => message.peerId === peerId)
  })
