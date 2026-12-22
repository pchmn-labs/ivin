import { PluginRpcs } from "@ivin/contracts/plugin"
import { Effect } from "effect"
import { Atom } from "effect/reactivity"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"

export const setFullTrustOf = Atom.family((project: string) =>
  serverRuntime.fn<boolean>()(
    Effect.fnUntraced(function* (enabled) {
      const client = yield* rpcClient(PluginRpcs)
      yield* client["plugin.setFullTrust"]({ project, enabled })
    }),
  ),
)
