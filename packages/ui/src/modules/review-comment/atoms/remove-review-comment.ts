import { ReviewCommentRpcs } from "@ivin/contracts/review-comment"
import { Effect } from "effect"
import { optimistic } from "@ivin/state/optimistic"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"
import { reviewCommentsOf } from "./list-review-comments.ts"

export const removeReviewCommentAtom = serverRuntime.fn<{
  readonly sessionId: string
  readonly id: string
}>()(
  Effect.fnUntraced(function* ({ sessionId, id }) {
    const client = yield* rpcClient(ReviewCommentRpcs)
    const comments = reviewCommentsOf(sessionId)
    const before = yield* comments.get(id)
    yield* optimistic<void>({
      apply: comments.remove(id),
      rollback: before ? comments.upsert([before]) : Effect.void,
    })(client["reviewComment.remove"]({ id }))
  }),
)
