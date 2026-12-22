import { SessionRpcs } from "@ivin/contracts/session"
import { Effect } from "effect"
import { Atom } from "effect/reactivity"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"
import { isAgentBusy } from "../rules/is-running.ts"
import { sessionsOf } from "./list-sessions.ts"
import { stopAskedAtOf } from "./stop-asked-at.ts"

export const interruptSessionAtom = serverRuntime.fn<{
  readonly projectPath: string
  readonly sessionId: string
}>()(
  Effect.fnUntraced(function* ({ projectPath, sessionId }) {
    const client = yield* rpcClient(SessionRpcs)
    const askedAt = Date.now()
    const before = yield* Atom.get(sessionsOf(projectPath).item(sessionId))
    const session = yield* client["session.interrupt"]({
      sessionId,
      ...(before !== undefined && { turn: before.turn }),
    })
    yield* sessionsOf(projectPath).upsert([session])
    // Messages given back mean the turn goes on: only they were taken out.
    const gaveBack = session.unreadMessages.length > (before?.unreadMessages.length ?? 0)
    // A later turn runs: the server ignored the Stop.
    const sameTurn = before === undefined || session.turn === before.turn
    if (isAgentBusy(session.status) && !gaveBack && sameTurn)
      yield* Atom.set(stopAskedAtOf(sessionId), askedAt)
    return session
  }),
  // A second Escape would otherwise cut short the first, which may be stopping the agent.
  { concurrent: true },
)
