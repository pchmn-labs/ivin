import { Effect, PubSub, Stream } from "effect"
import {
  ReviewCommentNotFound,
  type ReviewComment,
  type ReviewCommentChange,
} from "@ivin/contracts/review-comment"
import type { FakeState, RpcHandlers } from "./state.ts"

export const reviewCommentHandlers = (state: FakeState) => {
  const { existing, tick } = state
  const reviewComments = new Map<string, ReviewComment>()
  const reviewCommentChanges = Effect.runSync(PubSub.unbounded<ReviewCommentChange>())
  const reviewCommentsOf = (sessionId: string) =>
    [...reviewComments.values()].filter((comment) => comment.sessionId === sessionId)
  const removeReviewComment = (comment: ReviewComment) => {
    reviewComments.delete(comment.id)
    Effect.runSync(
      PubSub.publish(reviewCommentChanges, {
        _tag: "removed",
        id: comment.id,
        sessionId: comment.sessionId,
      }),
    )
  }
  return {
    "reviewComment.add": (fields: Omit<ReviewComment, "id" | "createdAt" | "updatedAt">) =>
      Effect.flatMap(existing(fields.sessionId), () =>
        Effect.sync(() => {
          const at = tick()
          const comment: ReviewComment = {
            ...fields,
            id: `review-comment-${state.nextId++}`,
            createdAt: at,
            updatedAt: at,
          }
          reviewComments.set(comment.id, comment)
          Effect.runSync(PubSub.publish(reviewCommentChanges, { _tag: "changed", comment }))
          return comment
        }),
      ),
    "reviewComment.update": ({ id, text }: { id: string; text: string }) =>
      Effect.suspend(() => {
        const found = reviewComments.get(id)
        if (!found) return Effect.fail(new ReviewCommentNotFound({ id }))
        const comment = { ...found, text, updatedAt: tick() }
        reviewComments.set(id, comment)
        Effect.runSync(PubSub.publish(reviewCommentChanges, { _tag: "changed", comment }))
        return Effect.succeed(comment)
      }),
    "reviewComment.remove": ({ id }: { id: string }) =>
      Effect.sync(() => {
        const comment = reviewComments.get(id)
        if (comment) removeReviewComment(comment)
      }),
    "reviewComment.clear": ({ sessionId }: { sessionId: string }) =>
      Effect.sync(() => reviewCommentsOf(sessionId).forEach(removeReviewComment)),
    "reviewComment.list": ({ sessionId }: { sessionId: string }) =>
      Effect.sync(() => reviewCommentsOf(sessionId)),
    "reviewComment.watch": ({ sessionId }: { sessionId: string }) =>
      Stream.unwrap(
        Effect.map(PubSub.subscribe(reviewCommentChanges), (subscription) =>
          Stream.fromIterable(
            reviewCommentsOf(sessionId).map((comment): ReviewCommentChange => ({
              _tag: "changed",
              comment,
            })),
          ).pipe(
            Stream.concat(
              Stream.fromSubscription(subscription).pipe(
                Stream.filter(
                  (change) =>
                    (change._tag === "changed" ? change.comment.sessionId : change.sessionId) ===
                    sessionId,
                ),
              ),
            ),
          ),
        ),
      ),
  } satisfies Partial<RpcHandlers>
}
