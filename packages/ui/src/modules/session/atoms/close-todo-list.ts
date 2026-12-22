import { SessionRpcs } from "@ivin/contracts/session"
import { Effect } from "effect"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"

export const closeTodoListAtom = serverRuntime.fn<{
  readonly sessionId: string
  readonly toolCallId: string
}>()(
  Effect.fnUntraced(function* ({ sessionId, toolCallId }) {
    const client = yield* rpcClient(SessionRpcs)
    yield* client["session.closeTodoList"]({ sessionId, toolCallId })
  }),
)
