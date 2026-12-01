import { Effect } from "effect"
import { ServerClient, serverRuntime } from "../../../core/server-client.ts"

export const clearReviewCommentsAtom = serverRuntime.fn<{ readonly sessionId: string }>()(
  Effect.fnUntraced(function* ({ sessionId }) {
    const client = yield* ServerClient
    yield* client["reviewComment.clear"]({ sessionId })
  }),
)
