import { PluginRpcs } from "@ivin/contracts/plugin"
import { Effect } from "effect"
import { Atom } from "effect/reactivity"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"

export const markChangesSeenOf = Atom.family((project: string) =>
  serverRuntime.fn<void>()(
    Effect.fnUntraced(function* () {
      const client = yield* rpcClient(PluginRpcs)
      yield* client["plugin.markChangesSeen"]({ project })
    }),
  ),
)
