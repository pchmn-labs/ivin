import type { TranscriptItemChange } from "@ivin/contracts/transcript"
import type { Effect } from "effect"
import { Context, Layer, type Scope, type Stream } from "effect"
import { makeWatcherFeed } from "../../../shared/usecases/watcher-feed.ts"

const WATCHER_BUFFER = 1024

// Tells `watchUsage` the session's context tokens changed; it is no item and `watchItems` drops it.
export type ContextChange = { readonly type: "context"; readonly sessionId: string }
export type FeedChange = Exclude<TranscriptItemChange, { type: "page" }> | ContextChange
type WatchedChange = TranscriptItemChange | ContextChange

export class ItemFeed extends Context.Service<
  ItemFeed,
  {
    readonly publish: (change: FeedChange) => Effect.Effect<void>
    readonly watch: (
      sessionId: string,
      current: Effect.Effect<readonly WatchedChange[]>,
    ) => Effect.Effect<Stream.Stream<WatchedChange>, never, Scope.Scope>
  }
>()("ivin/server/ItemFeed") {}

export const layerItemFeed = Layer.sync(ItemFeed)(() => {
  const feed = makeWatcherFeed<string, WatchedChange>({
    capacity: WATCHER_BUFFER,
    matches: (sessionId, change) =>
      change.type === "upsert"
        ? change.item.sessionId === sessionId
        : (change.type === "delta" || change.type === "context") && change.sessionId === sessionId,
  })
  return { publish: feed.publish, watch: feed.watch }
})
