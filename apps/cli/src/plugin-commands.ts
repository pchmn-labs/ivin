import { Effect } from "effect"
import type { Command } from "./command.ts"
import { Server } from "./connection.ts"

export const pluginCommands: Command = {
  name: "plugin commands",
  summary:
    "List the commands the plugins' server halves registered, with what each takes and returns",
  usage: "ivin plugin commands",
  description:
    "Prints each command a running server half registered, the plugin that registered it, and its description: what it takes and what it returns. `ivin run <command>` and a plugin's `ctx.commands.run` call these commands. A command whose plugin gave no description shows `no description`.",
  options: {},
  maxArguments: 0,
  run: () =>
    Effect.gen(function* () {
      const { client } = yield* Server
      const commands = yield* client["plugin.commands"]({})
      return {
        ok: true,
        text:
          commands.length === 0
            ? "No command registered, or the plugin host is not running."
            : commands
                .map(
                  ({ command, plugin, description }) =>
                    `${command}  (${plugin})\n  ${description ?? "no description"}`,
                )
                .join("\n"),
        json: { commands },
      }
    }).pipe(Effect.catchTag("RpcClientError", Effect.die)),
}
