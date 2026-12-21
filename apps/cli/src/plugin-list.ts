import type { ExternalPluginSource, PluginStatus } from "@ivin/contracts/plugin"
import { Effect } from "effect"
import type { Command } from "./command.ts"
import { Server } from "./connection.ts"
import { oneLine } from "./one-line.ts"

const originText = ({ url, path, ref, commit }: ExternalPluginSource) =>
  `${url}${path === null ? "" : ` --path ${path}`}${ref === null ? "" : ` --ref ${ref}`} @ ${commit.slice(0, 12)}`

export const pluginList: Command = {
  name: "plugin list",
  summary:
    "List the plugins, where each comes from, and whether each half is active, failed or disabled",
  usage: "ivin plugin list",
  description:
    "Prints one line per plugin: the ones ivin ships (builtin), those in ~/.ivin/plugins/ (user), those `ivin plugin install` installed (external, followed by the url, folder and ref it came from and the commit fetched last; one whose files the user has not trusted yet ends with `waits for the user's trust in the ivin app`) and those a trusted project ships (project), with the state of its UI half and of its server half: active, failed, disabled (turned off with `ivin plugin disable`, the plugin host stopped running it, or there is none), or none when the plugin has no such half. A server half is followed by the worker of the plugin host it runs in: builtin, or shared for the user and project plugins. The line ends with the projects the plugin is on in, `every project`, or `no project` when it is off or refused. A plugin whose manifest gives a description has it on the next line, indented. With --json, a user plugin also has its folder. `ivin plugin logs <id>` says why a half failed or was disabled.",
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
                  ({
                    id,
                    description,
                    source,
                    ui,
                    server,
                    group,
                    projects,
                    off,
                    refusal,
                    installedFrom,
                    waitsForTrust,
                  }: PluginStatus) =>
                    `${id.padEnd(width)}  ${source.padEnd(8)}${installedFrom === undefined ? "" : `  ${originText(installedFrom)}`}  ui: ${ui}  server: ${server}${group === undefined ? "" : ` (${group})`}  in: ${waitsForTrust === "new" || off === true || refusal !== undefined ? "no project" : projects === undefined ? "every project" : projects.length === 0 ? "no open project" : projects.join(", ")}${waitsForTrust === undefined ? "" : "  waits for the user's trust in the ivin app"}${description === undefined ? "" : `\n  ${oneLine(description)}`}`,
                )
                .join("\n"),
        json: { plugins },
      }
    }).pipe(Effect.catchTag("RpcClientError", Effect.die)),
}
