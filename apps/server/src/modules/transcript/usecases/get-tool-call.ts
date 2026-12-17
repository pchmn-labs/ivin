import { TranscriptItemNotFound } from "@ivin/contracts/transcript"
import { Effect } from "effect"
import { sessionToolKind } from "./session-tool-kind.ts"
import { TranscriptStore } from "./transcript-store.ts"

export const getToolCall = (sessionId: string, itemId: string) =>
  Effect.gen(function* () {
    const item = yield* (yield* TranscriptStore).item(sessionId, itemId)
    if (item?.type !== "tool_call") return yield* new TranscriptItemNotFound({ sessionId, itemId })
    const toolKind = yield* sessionToolKind(sessionId)
    return { ...item, kind: toolKind(item.name) }
  })
