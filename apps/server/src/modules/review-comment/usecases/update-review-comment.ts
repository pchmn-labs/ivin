import { ReviewCommentNotFound } from "@ivin/contracts/review-comment"
import { DateTime, Effect } from "effect"
import { ReviewCommentFeed } from "./review-comment-feed.ts"
import { ReviewCommentStore } from "./review-comment-store.ts"

export const updateReviewComment = (id: string, text: string) =>
  Effect.gen(function* () {
    const store = yield* ReviewCommentStore
    const found = yield* store.find(id)
    if (!found) return yield* new ReviewCommentNotFound({ id })
    const comment = { ...found, text, updatedAt: yield* DateTime.now }
    yield* store.save(comment)
    yield* (yield* ReviewCommentFeed).publish({ _tag: "changed", comment })
    return comment
  })
