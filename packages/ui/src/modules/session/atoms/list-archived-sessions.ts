import { SessionRpcs } from "@ivin/contracts/session"
import { Effect } from "effect"
import { Atom } from "effect/reactivity"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"

export const archivedSessionsOf = Atom.family((projectPath: string) =>
  serverRuntime.atom(
    Effect.gen(function* () {
      const client = yield* rpcClient(SessionRpcs)
      return yield* client["session.listArchived"]({ projectPath })
    }),
  ),
)
