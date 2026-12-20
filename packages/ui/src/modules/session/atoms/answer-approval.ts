import { SessionRpcs } from "@ivin/contracts/session"
import { Effect } from "effect"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"
import { sessionsOf } from "./list-sessions.ts"

export const answerApprovalAtom = serverRuntime.fn<{
  readonly projectPath: string
  readonly sessionId: string
  readonly requestId: string
  readonly allow: boolean
  readonly choice?: string
}>()(
  Effect.fnUntraced(function* ({ projectPath, sessionId, requestId, allow, choice }) {
    const client = yield* rpcClient(SessionRpcs)
    const session = yield* client["session.answerApproval"]({
      sessionId,
      requestId,
      allow,
      ...(choice === undefined ? {} : { choice }),
    })
    yield* sessionsOf(projectPath).upsert([session])
    return session
  }),
)
