import { SessionRpcs } from "@ivin/contracts/session"
import { Effect } from "effect"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"
import { sessionsOf } from "./list-sessions.ts"

export const createSessionAtom = serverRuntime.fn<{ projectPath: string }>()(
  Effect.fnUntraced(function* ({ projectPath }) {
    const client = yield* rpcClient(SessionRpcs)
    const session = yield* client["session.create"]({ projectPath })
    yield* sessionsOf(projectPath).upsert([session])
    return session
  }),
)
