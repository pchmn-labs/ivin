import { Effect } from "effect"
import type { Command } from "./command.ts"
import { Server } from "./connection.ts"

export const pluginList: Command = {
  name: "plugin list",
  summary:
    "List the plugins, where each comes from, and whether each half is active, failed or disabled",
  usage: "ivin plugin list",
  description:
    "Prints one line per plugin: the ones ivin ships (builtin), those in ~/.ivin/plugins/ (user) and those a trusted project ships (project), with the state of its UI half and of its server half: active, failed, disabled (turned off with `ivin plugin disable`, the plugin host stopped running it, or there is none), or none when the plugin has no such half. A server half is followed by the worker of the plugin host it runs in: builtin, or shared for the user and project plugins. The line ends with the projects the plugin is on in, `every project`, or `no project` when it is off or refused. `ivin plugin logs <id>` says why a half failed or was disabled.",
  options: {},
  maxArguments: 0,
  run: () =>
    Effect.gen(function* () {
      const { client } = yield* Server
      const plugins = yield* client["plugin.status"]()
      const width = Math.max(0, ...plugins.map(({ id }) => id.length))
      return {
        ok: true,
        text:
          plugins.length === 0
            ? "No plugin."
            : plugins
                .map(
                  ({ id, source, ui, server, group, projects, off, refusal }) =>
                    `${id.padEnd(width)}  ${source.padEnd(7)}  ui: ${ui}  server: ${server}${group === undefined ? "" : ` (${group})`}  in: ${off === true || refusal !== undefined ? "no project" : projects === undefined ? "every project" : projects.length === 0 ? "no open project" : projects.join(", ")}`,
                )
                .join("\n"),
        json: { plugins },
      }
    }).pipe(Effect.catchTag("RpcClientError", Effect.die)),
}
