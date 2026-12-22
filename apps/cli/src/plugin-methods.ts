import type { PluginMethod } from "@ivin/contracts/plugin"
import { Effect } from "effect"
import type { Command } from "./command.ts"
import { Server } from "./connection.ts"

export const methodText = ({
  method,
  plugin,
  description,
  args,
  agentTool,
  protected: guarded,
}: PluginMethod) =>
  [
    `${method}  (${plugin}${agentTool ? ", agent tool" : ""}${guarded !== undefined ? ", protected" : ""})`,
    `  ${description ?? "no description"}`,
    ...(args === undefined ? [] : [`  args: ${JSON.stringify(args)}`]),
  ].join("\n")

export const pluginMethods: Command = {
  name: "plugin methods",
  summary: "List the methods the plugins' server halves registered, with what each takes and does",
  usage: "ivin plugin methods",
  description:
    "Prints each method a running server half registered, the plugin that registered it, whether it is an agent tool or protected (only a plugin or a mini-app that lists it in its permissions can call it), its description, and the JSON Schema its arguments are checked against. `ivin run <method>` and a plugin's `ctx.methods.call` call them. A method whose plugin gave no description shows `no description`.",
  options: {},
  maxArguments: 0,
  run: () =>
    Effect.gen(function* () {
      const { client } = yield* Server
      const methods = yield* client["plugin.methods"]({})
      return {
        ok: true,
        text:
          methods.length === 0
            ? "No method registered, or the plugin host is not running."
            : methods.map(methodText).join("\n"),
        json: { methods },
      }
    }).pipe(Effect.catchTag("RpcClientError", Effect.die)),
}
