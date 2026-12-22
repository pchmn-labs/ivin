import { PluginRpcs } from "@ivin/contracts/plugin"
import { Effect, Stream } from "effect"
import { Atom } from "effect/reactivity"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"
import { pluginStatusAtom } from "./plugin-status.ts"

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

// One per plugin, so a failure shows on the plugin it belongs to. Kept alive: the call must finish
// even when its card or line leaves the screen first.
export const trustExternalPluginOf = Atom.family((_version: string) =>
  serverRuntime
    .fn<{ readonly id: string; readonly hash: string }>()(
      Effect.fnUntraced(function* (version, get) {
        const client = yield* rpcClient(PluginRpcs)
        yield* client["plugin.trustExternal"](version)
        get.refresh(pluginStatusAtom)
      }),
    )
    .pipe(Atom.keepAlive),
)

export const updateExternalPluginOf = Atom.family((id: string) =>
  serverRuntime
    .fn<void>()(
      Effect.fnUntraced(function* (_, get) {
        const client = yield* rpcClient(PluginRpcs)
        const { outcome } = yield* client["plugin.update"]({ id })
        get.refresh(pluginStatusAtom)
        return outcome
      }),
    )
    .pipe(Atom.keepAlive),
)

export const uninstallExternalPluginOf = Atom.family((id: string) =>
  serverRuntime
    .fn<void>()(
      Effect.fnUntraced(function* (_, get) {
        const client = yield* rpcClient(PluginRpcs)
        // Uninstalled elsewhere: the page only has to read the plugins again.
        yield* client["plugin.uninstall"]({ id }).pipe(
          Effect.catchTag("PluginNotFound", () => Effect.void),
        )
        get.refresh(pluginStatusAtom)
      }),
    )
    .pipe(Atom.keepAlive),
)
