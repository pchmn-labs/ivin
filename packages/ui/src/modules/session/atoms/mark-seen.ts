import { Effect } from "effect"
import { ServerClient, serverRuntime } from "../../../core/server-client.ts"

export const markSeenAtom = serverRuntime.fn<{ readonly sessionId: string }>()(
  Effect.fnUntraced(function* ({ sessionId }) {
    // A failure leaves the session unseen, marked again when the window or the session is shown next.
    yield* (yield* ServerClient)["session.markSeen"]({ sessionId }).pipe(Effect.ignore)
  }),
)
