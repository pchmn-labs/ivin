import { Effect } from "effect"
import { CommandFailed, type Command, type Input, UsageError } from "./command.ts"
import { Server } from "./connection.ts"

const urlOf = (input: Input) => {
  const url = input.positionals[0]?.trim() ?? ""
  return url === "" ? new UsageError({ message: "ivin plugin install needs a git url." }) : url
}

const stringOption = (input: Input, name: string) => {
  const value = input.values[name]
  return typeof value === "string" ? value : undefined
}

export const WAITS_FOR_TRUST =
  "It runs once you trust it in ivin, which asks in the app now or at its next launch."

export const pluginInstall: Command = {
  name: "plugin install",
  summary: "Install a plugin from a git repository, to run once the user trusts it in the app",
  usage: "ivin plugin install <git-url> [--path <subfolder>] [--ref <branch|tag|commit>]",
  description:
    "Clones the repository with your own git config and credentials, never asking for a password, and installs the plugin at its root, or in --path, as an external plugin in ~/.ivin/external-plugins/<id>/, recording where it came from. --ref takes a branch, a tag or a full commit id; without it, the default branch. The plugin does not run until the user trusts it in the ivin app, which shows its permissions: no command can trust it. `ivin plugin update <id>` fetches it again and `ivin plugin uninstall <id>` removes it.",
  options: {
    path: {
      type: "string",
      value: "subfolder",
      description: "The repository's folder that holds the plugin",
    },
    ref: { type: "string", value: "ref", description: "A branch, a tag or a full commit id" },
  },
  maxArguments: 1,
  timeLimitSeconds: 600,
  check: (input) => {
    const url = urlOf(input)
    return url instanceof UsageError ? url : null
  },
  run: (input) =>
    Effect.gen(function* () {
      const url = urlOf(input)
      if (url instanceof UsageError) return yield* url
      const path = stringOption(input, "path")
      const ref = stringOption(input, "ref")
      const { client } = yield* Server
      const installed = yield* client["plugin.install"]({
        url,
        ...(path !== undefined && { path }),
        ...(ref !== undefined && { ref }),
      }).pipe(
        Effect.catchTag("PluginNotInstalled", ({ reason }) =>
          Effect.fail(new CommandFailed({ reason: "notInstalled", message: reason })),
        ),
      )
      return {
        ok: true,
        text: `Installed plugin ${installed.id} at ${installed.commit.slice(0, 12)}. ${WAITS_FOR_TRUST}`,
        json: { plugin: installed },
      }
    }).pipe(Effect.catchTag("RpcClientError", Effect.die)),
}
