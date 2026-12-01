import type { ReviewCommentChange } from "@ivin/contracts/review-comment"
import { Effect, Stream } from "effect"
import { listReviewComments } from "./list-review-comments.ts"
import { ReviewCommentFeed } from "./review-comment-feed.ts"
import type { ReviewCommentStore } from "./review-comment-store.ts"

export const watchReviewComments = (sessionId: string) =>
  Stream.unwrap(
    Effect.gen(function* () {
      const current = listReviewComments(sessionId).pipe(
        Effect.map((comments) =>
          comments.map((comment): ReviewCommentChange => ({ _tag: "changed", comment })),
        ),
      )
      const context = yield* Effect.context<ReviewCommentStore>()
      const changes = yield* (yield* ReviewCommentFeed).watch(
        sessionId,
        Effect.provide(current, context),
      )
      return Stream.fromIterable(yield* current).pipe(Stream.concat(changes))
    }),
  )
