import { TranscriptRpcs } from "@ivin/contracts/transcript"
import { Effect } from "effect"
import { Atom, AsyncResult } from "effect/reactivity"
import type { TranscriptItem } from "@ivin/contracts/transcript"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"
import { transcriptOf } from "./get-items.ts"

const keyOf = (sessionId: string, itemIds: ReadonlyArray<string>) =>
  [sessionId, ...itemIds].join("\n")

const idsOf = (key: string) => {
  const [sessionId = "", ...itemIds] = key.split("\n")
  return { sessionId, itemIds }
}

// Items the transcript has not loaded, or has trimmed, are read from the server.
const storedItems = Atom.family((key: string) => {
  const { sessionId, itemIds } = idsOf(key)
  return serverRuntime.atom(
    Effect.gen(function* () {
      const client = yield* rpcClient(TranscriptRpcs)
      return yield* Effect.forEach(
        itemIds,
        (itemId) =>
          client["transcript.getItemPosition"]({ sessionId, itemId }).pipe(
            Effect.flatMap((position) =>
              client["transcript.getItems"]({ sessionId, position, before: 0, after: 1 }),
            ),
            Effect.map((page) => page.items.filter((item) => item.id === itemId)),
            Effect.catchTag("TranscriptItemNotFound", () =>
              Effect.succeed<ReadonlyArray<TranscriptItem>>([]),
            ),
          ),
        { concurrency: 4 },
      ).pipe(Effect.map((found) => found.flat()))
    }),
  )
})

// Usage and task items have no type in the plugin API.
type ShownItem = Exclude<TranscriptItem, { readonly type: "usage" | "task" }>

const isShown = (item: TranscriptItem): item is ShownItem =>
  item.type !== "usage" && item.type !== "task"

// Undefined while one is read; an item the session no longer has is left out.
const itemsFamily = Atom.family((key: string) => {
  const { sessionId, itemIds } = idsOf(key)
  return Atom.readable((get): ReadonlyArray<ShownItem> | undefined => {
    const { list } = transcriptOf(sessionId)
    const loaded = itemIds.map((itemId) => get(list.item(itemId)))
    if (loaded.every((item): item is TranscriptItem => item !== undefined))
      return loaded.filter(isShown)
    const stored = get(storedItems(key))
    return AsyncResult.isSuccess(stored) ? stored.value.filter(isShown) : undefined
  })
})

export const transcriptItemsOf = (sessionId: string, itemIds: ReadonlyArray<string>) =>
  itemsFamily(keyOf(sessionId, itemIds))
