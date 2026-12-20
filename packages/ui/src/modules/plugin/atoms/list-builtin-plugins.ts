import { PluginRpcs } from "@ivin/contracts/plugin"
import { Effect } from "effect"
import { Atom } from "effect/reactivity"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"

export const listBuiltinPluginsAtom = serverRuntime
  .atom(
    Effect.gen(function* () {
      const client = yield* rpcClient(PluginRpcs)
      return yield* client["plugin.listBuiltin"]()
    }),
  )
  .pipe(Atom.keepAlive)
