import { SessionRpcs } from "@ivin/contracts/session"
import { Effect } from "effect"
import { Atom } from "effect/reactivity"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"

// Read while a component shows it: the server stops the agent's process once no one waits.
export const accountUsageOf = Atom.family((sessionId: string) =>
  serverRuntime.atom(
    Effect.gen(function* () {
      const client = yield* rpcClient(SessionRpcs)
      return yield* client["session.readAccountUsage"]({ sessionId })
    }),
  ),
)
