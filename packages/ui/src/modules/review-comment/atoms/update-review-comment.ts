import { ReviewCommentRpcs } from "@ivin/contracts/review-comment"
import { Effect } from "effect"
import type { ReviewComment } from "@ivin/contracts/review-comment"
import { optimistic } from "@ivin/state/optimistic"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"
import { reviewCommentsOf } from "./list-review-comments.ts"

export const updateReviewCommentAtom = serverRuntime.fn<{
  readonly sessionId: string
  readonly id: string
  readonly text: string
}>()(
  Effect.fnUntraced(function* ({ sessionId, id, text }) {
    const client = yield* rpcClient(ReviewCommentRpcs)
    const comments = reviewCommentsOf(sessionId)
    const before = yield* comments.get(id)
    yield* optimistic<ReviewComment>({
      apply: before ? comments.upsert([{ ...before, text }]) : Effect.void,
      rollback: before ? comments.upsert([before]) : Effect.void,
      reconcile: (comment) => comments.upsert([comment]),
    })(client["reviewComment.update"]({ id, text }))
  }),
)
