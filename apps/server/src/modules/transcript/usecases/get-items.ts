import { Effect } from "effect"
import { shortenItem } from "../rules/shorten-tool-call.ts"
import { sessionToolKind } from "./session-tool-kind.ts"
import { ensureItems } from "./ensure-items.ts"
import { TranscriptStore } from "./transcript-store.ts"

export const getItems = (
  sessionId: string,
  position: number | null,
  before: number,
  after: number,
) =>
  Effect.gen(function* () {
    const store = yield* TranscriptStore
    const toolKind = yield* sessionToolKind(sessionId)
    yield* ensureItems(sessionId)
    const page = yield* store.itemsPage(sessionId, position, before, after)
    return {
      ...page,
      items: page.items.map((item) =>
        // The harness's tool table may have changed since the item was stored.
        shortenItem(item.type === "tool_call" ? { ...item, kind: toolKind(item.name) } : item),
      ),
    }
  })
