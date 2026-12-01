import type { ReviewCommentChange } from "@ivin/contracts/review-comment"
import { Context, type Effect, Layer, type Scope, type Stream } from "effect"
import { makeWatcherFeed } from "../../../shared/usecases/watcher-feed.ts"

const WATCHER_BUFFER = 256

const sessionOf = (change: ReviewCommentChange) =>
  change._tag === "changed" ? change.comment.sessionId : change.sessionId

export class ReviewCommentFeed extends Context.Service<
  ReviewCommentFeed,
  {
    readonly publish: (change: ReviewCommentChange) => Effect.Effect<void>
    readonly watch: (
      sessionId: string,
      current: Effect.Effect<readonly ReviewCommentChange[]>,
    ) => Effect.Effect<Stream.Stream<ReviewCommentChange>, never, Scope.Scope>
  }
>()("ivin/server/ReviewCommentFeed") {}

export const layerReviewCommentFeed = Layer.sync(ReviewCommentFeed)(() => {
  const feed = makeWatcherFeed<string, ReviewCommentChange>({
    capacity: WATCHER_BUFFER,
    matches: (sessionId, change) => sessionOf(change) === sessionId,
    isRemoval: (change) => change._tag === "removed",
  })
  return { publish: feed.publish, watch: feed.watch }
})
