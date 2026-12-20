import { Effect } from "effect"
import { type Command, UsageError } from "./command.ts"
import { Server } from "./connection.ts"
import { pluginIdOf } from "./plugin-id.ts"
import { notExternal } from "./plugin-update.ts"

export const pluginUninstall: Command = {
  name: "plugin uninstall",
  summary: "Remove an external plugin, its files and the versions the user trusted",
  usage: "ivin plugin uninstall <id>",
  description:
    "Unloads the plugin from the app and removes ~/.ivin/external-plugins/<id>/, where it came from and the versions the user trusted: installed again, it asks for trust again. A plugin in ~/.ivin/plugins/ is not an external plugin: remove its folder yourself.",
  options: {},
  maxArguments: 1,
  timeLimitSeconds: 60,
  check: (input) => {
    const id = pluginIdOf(input, "uninstall")
    return id instanceof UsageError ? id : null
  },
  run: (input) =>
    Effect.gen(function* () {
      const id = pluginIdOf(input, "uninstall")
      if (id instanceof UsageError) return yield* id
      const { client } = yield* Server
      yield* client["plugin.uninstall"]({ id }).pipe(
        Effect.catchTag("PluginNotFound", () => notExternal(id)),
      )
      return { ok: true, text: `Uninstalled plugin ${id}.`, json: { id } }
    }).pipe(Effect.catchTag("RpcClientError", Effect.die)),
}
