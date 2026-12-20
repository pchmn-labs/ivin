import { PluginRpcs } from "@ivin/contracts/plugin"
import { Effect, Stream } from "effect"
import { Atom } from "effect/reactivity"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"

export const externalPluginsAtom = serverRuntime
  .atom(
    Stream.unwrap(
      Effect.gen(function* () {
        const client = yield* rpcClient(PluginRpcs)
        return client["plugin.externalPlugins"]()
      }),
    ),
  )
  .pipe(Atom.keepAlive)

// One per plugin, so a failure shows on the plugin it belongs to.
export const trustExternalPluginOf = Atom.family((_id: string) =>
  serverRuntime.fn<{ readonly id: string; readonly hash: string }>()(
    Effect.fnUntraced(function* (version) {
      const client = yield* rpcClient(PluginRpcs)
      yield* client["plugin.trustExternal"](version)
    }),
  ),
)
