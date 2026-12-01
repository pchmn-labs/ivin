import { Effect } from "effect"
import { ReviewCommentFeed } from "./review-comment-feed.ts"
import { ReviewCommentStore } from "./review-comment-store.ts"

export const removeReviewComment = (id: string) =>
  Effect.gen(function* () {
    const store = yield* ReviewCommentStore
    const comment = yield* store.find(id)
    if (!comment) return
    yield* store.remove(id)
    yield* (yield* ReviewCommentFeed).publish({ _tag: "removed", id, sessionId: comment.sessionId })
  })
