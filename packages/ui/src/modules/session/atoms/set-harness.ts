import { Effect } from "effect"
import type { Harness } from "@ivin/contracts/harness"
import { ServerClient, serverRuntime } from "../../../core/server-client.ts"
import { sessionsOf } from "./list-sessions.ts"

// Not optimistic: the server also resets the run options to the new harness's defaults.
export const setHarnessAtom = serverRuntime.fn<{
  readonly projectPath: string
  readonly sessionId: string
  readonly harness: Harness
}>()(
  Effect.fnUntraced(function* ({ projectPath, sessionId, harness }) {
    const client = yield* ServerClient
    const session = yield* client["session.setHarness"]({ sessionId, harness })
    yield* sessionsOf(projectPath).upsert([session])
    return session
  }),
  { concurrent: true },
)
