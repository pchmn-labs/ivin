import { SessionRpcs } from "@ivin/contracts/session"
import { Effect } from "effect"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"
import { sessionsOf } from "./list-sessions.ts"

export const createSessionAtom = serverRuntime.fn<{
  readonly projectPath: string
  readonly parentSessionId?: string | undefined
}>()(
  Effect.fnUntraced(function* ({ projectPath, parentSessionId }) {
    const client = yield* rpcClient(SessionRpcs)
    const session = yield* client["session.create"]({ projectPath, parentSessionId })
    yield* sessionsOf(projectPath).upsert([session])
    return session
  }),
)
