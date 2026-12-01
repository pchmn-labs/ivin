import type { ReviewComment } from "@ivin/contracts/review-comment"
import { SessionNotFound } from "@ivin/contracts/session"
import { DateTime, Effect } from "effect"
import { ReviewCommentFeed } from "./review-comment-feed.ts"
import { ReviewCommentStore } from "./review-comment-store.ts"

export const addReviewComment = (fields: Omit<ReviewComment, "id" | "createdAt" | "updatedAt">) =>
  Effect.gen(function* () {
    const store = yield* ReviewCommentStore
    if (!(yield* store.sessionExists(fields.sessionId))) {
      return yield* new SessionNotFound({ sessionId: fields.sessionId })
    }
    const now = yield* DateTime.now
    const comment: ReviewComment = {
      ...fields,
      id: crypto.randomUUID(),
      createdAt: now,
      updatedAt: now,
    }
    yield* store.save(comment)
    yield* (yield* ReviewCommentFeed).publish({ _tag: "changed", comment })
    return comment
  })
