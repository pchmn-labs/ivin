import { Schema } from "effect"
import { Rpc, RpcGroup } from "effect/rpc"
import { SessionNotFound } from "./session.ts"

export const ReviewCommentKind = Schema.Literals(["working", "committed"])
export type ReviewCommentKind = typeof ReviewCommentKind.Type

export const ReviewCommentQuoteLine = Schema.Struct({
  kind: Schema.Literals(["context", "added", "deleted"]),
  text: Schema.String,
})
export type ReviewCommentQuoteLine = typeof ReviewCommentQuoteLine.Type

export const ReviewCommentStart = Schema.Struct({
  oldLine: Schema.NullOr(Schema.Int),
  newLine: Schema.NullOr(Schema.Int),
})
export type ReviewCommentStart = typeof ReviewCommentStart.Type

const commentText = Schema.String.check(Schema.isTrimmed(), Schema.isNonEmpty())

const reviewCommentFields = {
  sessionId: Schema.String,
  path: Schema.String,
  // The Changes group whose diff the comment was written on.
  kind: ReviewCommentKind,
  // The commented lines as the diff showed them: a later diff that lacks them makes the comment outdated.
  quote: Schema.NonEmptyArray(ReviewCommentQuoteLine),
  start: ReviewCommentStart,
  text: commentText,
}

export const ReviewComment = Schema.Struct({
  id: Schema.String,
  ...reviewCommentFields,
  createdAt: Schema.DateTimeUtcFromMillis,
  updatedAt: Schema.DateTimeUtcFromMillis,
})
export type ReviewComment = typeof ReviewComment.Type

export const ReviewCommentChange = Schema.Union([
  Schema.TaggedStruct("changed", { comment: ReviewComment }),
  Schema.TaggedStruct("removed", { id: Schema.String, sessionId: Schema.String }),
])
export type ReviewCommentChange = typeof ReviewCommentChange.Type

export class ReviewCommentNotFound extends Schema.TaggedError<ReviewCommentNotFound>()(
  "ReviewCommentNotFound",
  { id: Schema.String },
) {}

export const ReviewCommentRpcs = RpcGroup.make(
  Rpc.make("reviewComment.add", {
    payload: reviewCommentFields,
    success: ReviewComment,
    error: SessionNotFound,
  }),
  Rpc.make("reviewComment.update", {
    payload: { id: Schema.String, text: commentText },
    success: ReviewComment,
    error: ReviewCommentNotFound,
  }),
  // Removing a comment that is already gone succeeds.
  Rpc.make("reviewComment.remove", {
    payload: { id: Schema.String },
  }),
  Rpc.make("reviewComment.clear", {
    payload: { sessionId: Schema.String },
  }),
  // Oldest first.
  Rpc.make("reviewComment.list", {
    payload: { sessionId: Schema.String },
    success: Schema.Array(ReviewComment),
  }),
  // The session's comments as `changed`, then each change.
  Rpc.make("reviewComment.watch", {
    payload: { sessionId: Schema.String },
    success: ReviewCommentChange,
    stream: true,
  }),
)
