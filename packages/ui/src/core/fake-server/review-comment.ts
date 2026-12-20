import { Effect, PubSub, Stream } from "effect"
import {
  ReviewCommentNotFound,
  ReviewCommentRpcs,
  type ReviewComment,
  type ReviewCommentChange,
} from "@ivin/contracts/review-comment"
import { SessionNotFound } from "@ivin/contracts/session"
import { makeFakeClock, type FakeClock } from "./core.ts"

export interface FakeReviewCommentOptions {
  readonly clock?: FakeClock
  readonly hasSession?: (sessionId: string) => boolean
}

export const fakeReviewCommentSlice = (options: FakeReviewCommentOptions = {}) => {
  const clock = options.clock ?? makeFakeClock()
  const hasSession = options.hasSession ?? (() => true)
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

  const handlers = ReviewCommentRpcs.of({
    "reviewComment.add": (fields: Omit<ReviewComment, "id" | "createdAt" | "updatedAt">) =>
      Effect.suspend(() => {
        if (!hasSession(fields.sessionId))
          return Effect.fail(new SessionNotFound({ sessionId: fields.sessionId }))
        const at = clock.tick()
        const comment: ReviewComment = {
          ...fields,
          id: `review-comment-${clock.nextId()}`,
          createdAt: at,
          updatedAt: at,
        }
        reviewComments.set(comment.id, comment)
        Effect.runSync(PubSub.publish(reviewCommentChanges, { _tag: "changed", comment }))
        return Effect.succeed(comment)
      }),
    "reviewComment.update": ({ id, text }: { id: string; text: string }) =>
      Effect.suspend(() => {
        const found = reviewComments.get(id)
        if (!found) return Effect.fail(new ReviewCommentNotFound({ id }))
        const comment = { ...found, text, updatedAt: clock.tick() }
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
  })

  return { group: ReviewCommentRpcs, handlers, controls: {} }
}
