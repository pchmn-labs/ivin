import { Effect } from "effect"
import { CommandFailed, type Command, UsageError } from "./command.ts"
import { Server } from "./connection.ts"
import { pluginIdOf } from "./plugin-id.ts"
import { WAITS_FOR_TRUST } from "./plugin-install.ts"

export const notExternal = (id: string) =>
  Effect.fail(
    new CommandFailed({
      reason: "pluginNotFound",
      message: `No external plugin has the id ${id}. \`ivin plugin list\` shows them as external.`,
    }),
  )

export const pluginUpdate: Command = {
  name: "plugin update",
  summary: "Fetch an external plugin again from where it was installed",
  usage: "ivin plugin update <id>",
  description:
    "Fetches the repository the plugin was installed from at the latest commit of its branch or tag, and replaces the files in ~/.ivin/external-plugins/<id>/, including any you changed there. A plugin installed at a commit id has nothing to update. Until the user trusts the new files in the ivin app, where the diff shows, the version trusted before keeps running.",
  options: {},
  maxArguments: 1,
  timeLimitSeconds: 600,
  check: (input) => {
    const id = pluginIdOf(input, "update")
    return id instanceof UsageError ? id : null
  },
  run: (input) =>
    Effect.gen(function* () {
      const id = pluginIdOf(input, "update")
      if (id instanceof UsageError) return yield* id
      const { client } = yield* Server
      const update = yield* client["plugin.update"]({ id }).pipe(
        Effect.catchTags({
          PluginNotFound: () => notExternal(id),
          PluginNotInstalled: ({ reason }) =>
            Effect.fail(new CommandFailed({ reason: "notUpdated", message: reason })),
        }),
      )
      const commit = update.commit.slice(0, 12)
      const text =
        update.outcome === "pinned"
          ? `${id} was installed at commit ${commit}: there is nothing to update.`
          : update.outcome === "unchanged"
            ? `${id} is at the latest commit, ${commit}.`
            : `Updated plugin ${id} to ${commit}. ${WAITS_FOR_TRUST}`
      return { ok: true, text, json: { plugin: update } }
    }).pipe(Effect.catchTag("RpcClientError", Effect.die)),
}
