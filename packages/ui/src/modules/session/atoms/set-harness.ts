import { Effect } from "effect"
import type { Harness } from "@ivin/contracts/harness"
import type { Session } from "@ivin/contracts/session"
import { optimistic } from "@ivin/state/optimistic"
import { ServerClient, serverRuntime } from "../../../core/server-client.ts"
import { sessionsOf } from "./list-sessions.ts"

// Only the harness is optimistic: the server picks the run options, until then shown as they were.
export const setHarnessAtom = serverRuntime.fn<{
  readonly projectPath: string
  readonly sessionId: string
  readonly harness: Harness
}>()(
  Effect.fnUntraced(function* ({ projectPath, sessionId, harness }) {
    const client = yield* ServerClient
    const sessions = sessionsOf(projectPath)
    const before = yield* sessions.get(sessionId)
    return yield* optimistic<Session>({
      apply: before ? sessions.upsert([{ ...before, harness }]) : Effect.void,
      rollback: before ? sessions.upsert([before]) : Effect.void,
      reconcile: (session) => sessions.upsert([session]),
    })(client["session.setHarness"]({ sessionId, harness }))
  }),
  { concurrent: true },
)
