import { ReviewCommentRpcs } from "@ivin/contracts/review-comment"
import { Effect } from "effect"
import type { ReviewComment } from "@ivin/contracts/review-comment"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"
import { reviewCommentsOf } from "./list-review-comments.ts"

export const addReviewCommentAtom = serverRuntime.fn<
  Omit<ReviewComment, "id" | "createdAt" | "updatedAt">
>()(
  Effect.fnUntraced(function* (fields) {
    const client = yield* rpcClient(ReviewCommentRpcs)
    const comment = yield* client["reviewComment.add"](fields)
    yield* reviewCommentsOf(fields.sessionId).upsert([comment])
    return comment
  }),
)
