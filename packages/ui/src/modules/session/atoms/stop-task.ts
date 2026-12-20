import { SessionRpcs } from "@ivin/contracts/session"
import { Effect } from "effect"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"

export const stopTaskAtom = serverRuntime.fn<{
  readonly sessionId: string
  readonly taskId: string
}>()(
  Effect.fnUntraced(function* ({ sessionId, taskId }) {
    const client = yield* rpcClient(SessionRpcs)
    yield* client["session.stopTask"]({ sessionId, taskId })
  }),
)
