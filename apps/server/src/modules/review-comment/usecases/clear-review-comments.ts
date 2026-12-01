import { Effect } from "effect"
import { ReviewCommentFeed } from "./review-comment-feed.ts"
import { ReviewCommentStore } from "./review-comment-store.ts"

export const clearReviewComments = (sessionId: string) =>
  Effect.gen(function* () {
    const store = yield* ReviewCommentStore
    const feed = yield* ReviewCommentFeed
    const removed = yield* store.list(sessionId)
    yield* store.removeBySession(sessionId)
    yield* Effect.forEach(removed, ({ id }) => feed.publish({ _tag: "removed", id, sessionId }), {
      discard: true,
    })
  })
