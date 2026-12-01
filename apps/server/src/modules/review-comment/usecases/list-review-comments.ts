import { Effect } from "effect"
import { ReviewCommentStore } from "./review-comment-store.ts"

export const listReviewComments = (sessionId: string) =>
  Effect.gen(function* () {
    return yield* (yield* ReviewCommentStore).list(sessionId)
  })
