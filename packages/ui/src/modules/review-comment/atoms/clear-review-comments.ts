import { ReviewCommentRpcs } from "@ivin/contracts/review-comment"
import { Effect } from "effect"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"

export const clearReviewCommentsAtom = serverRuntime.fn<{ readonly sessionId: string }>()(
  Effect.fnUntraced(function* ({ sessionId }) {
    const client = yield* rpcClient(ReviewCommentRpcs)
    yield* client["reviewComment.clear"]({ sessionId })
  }),
)
