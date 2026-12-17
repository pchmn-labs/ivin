import { Effect } from "effect"
import { shortenItem } from "../rules/shorten-tool-call.ts"
import { TranscriptStore } from "./transcript-store.ts"

export const getTaskItems = (sessionId: string, toolCallId: string) =>
  Effect.gen(function* () {
    const items = yield* (yield* TranscriptStore).itemsOfTask(sessionId, toolCallId)
    return items.map(shortenItem)
  })
