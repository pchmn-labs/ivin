import { PluginRpcs } from "@ivin/contracts/plugin"
import { Effect, Stream } from "effect"
import { Atom } from "effect/reactivity"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"

export const listBuiltinPluginsAtom = serverRuntime
  .atom(
    Stream.unwrap(Effect.map(rpcClient(PluginRpcs), (client) => client["plugin.listBuiltin"]())),
  )
  .pipe(Atom.keepAlive)
