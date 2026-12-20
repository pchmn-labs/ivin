import { PluginRpcs } from "@ivin/contracts/plugin"
import { Effect, Stream } from "effect"
import { Atom } from "effect/reactivity"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"

export const projectPluginsAtom = serverRuntime
  .atom(
    Stream.unwrap(
      Effect.gen(function* () {
        const client = yield* rpcClient(PluginRpcs)
        return client["plugin.projectPlugins"]()
      }),
    ),
  )
  .pipe(Atom.keepAlive)
