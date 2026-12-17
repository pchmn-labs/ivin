import type { Session } from "@ivin/contracts/session"
import { Effect } from "effect"
import { ServerClient, serverRuntime } from "../../../core/server-client.ts"

export const markSeenAtom = serverRuntime.fn<Pick<Session, "id" | "statusChangedAt">>()(
  Effect.fnUntraced(function* ({ id, statusChangedAt }) {
    // A failure leaves the session unseen; a replay after a server restart clears no later turn.
    yield* (yield* ServerClient)
      ["session.markSeen"]({ sessionId: id, statusChangedAt })
      .pipe(Effect.ignore)
  }),
)
