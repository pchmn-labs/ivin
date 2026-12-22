import { Effect } from "effect"
import { resolve } from "node:path"
import { CommandFailed, type Command, UsageError } from "./command.ts"
import { Server } from "./connection.ts"
import { pluginIdOf, pluginNotFound } from "./plugin-id.ts"

const setEnabledCommand = (enabled: boolean): Command => {
  const verb = enabled ? "enable" : "disable"
  return {
    name: `plugin ${verb}`,
    summary: enabled
      ? "Turn a disabled plugin on again, in every project or in one"
      : "Turn a plugin off, in every project or in one",
    usage: `ivin plugin ${verb} <id> [--project <path>]`,
    description: enabled
      ? "Loads both halves of a plugin that was disabled, in the window and in the plugin host, and puts it on in every project. With --project, adds that project to the projects the plugin is on in, and leaves a plugin already on in every project as it is. The choice is kept across relaunches."
      : "Unloads both halves of the plugin, in the window and in the plugin host, whether it is built in, in ~/.ivin/plugins, external or in a trusted project. With --project, the plugin only stops showing in that project: its contributions, commands, views and agent tools leave it, and its server half keeps running for the other projects; a plugin left on in no project is off. The choice is kept across relaunches; `ivin plugin list` shows the plugin as disabled, or the projects it is on in, and `ivin plugin enable <id>` turns it on in every project again. A project plugin is on in the projects that ship it, so --project does not apply to it.",
    options: {
      project: {
        type: "string",
        description: "The project's folder or .code-workspace file, as ivin opened it",
      },
    },
    maxArguments: 1,
    timeLimitSeconds: 60,
    check: (input) => {
      const id = pluginIdOf(input, verb)
      return id instanceof UsageError ? id : null
    },
    run: (input) =>
      Effect.gen(function* () {
        const id = pluginIdOf(input, verb)
        if (id instanceof UsageError) return yield* id
        const given = input.values["project"]
        const project = typeof given === "string" ? resolve(given) : undefined
        const { client } = yield* Server
        yield* client["plugin.setEnabled"]({
          id,
          enabled,
          ...(project !== undefined && { project }),
        }).pipe(
          Effect.catchTag("PluginNotFound", () => pluginNotFound(id)),
          Effect.catchTag("PluginProjectsFixed", () =>
            Effect.fail(
              new CommandFailed({
                reason: "pluginProjectsFixed",
                message: `${id} is a project plugin: it is on in the projects that ship it. Turn it off everywhere with ivin plugin disable ${id}.`,
              }),
            ),
          ),
          Effect.catchTag("PluginProjectsInSafeMode", () =>
            Effect.fail(
              new CommandFailed({
                reason: "pluginProjectsInSafeMode",
                message: `ivin runs in safe mode, where a plugin is only on or off everywhere. Leave safe mode to pick the projects of ${id}.`,
              }),
            ),
          ),
          Effect.catchTag("ProjectNotFound", ({ path }) =>
            Effect.fail(
              new CommandFailed({
                reason: "projectNotFound",
                message: `ivin never opened a project at ${path}. Give the folder or the .code-workspace file of a project ivin opened.`,
              }),
            ),
          ),
        )
        const where = project === undefined ? "" : ` in ${project}`
        return {
          ok: true,
          text: `${enabled ? "Enabled" : "Disabled"} plugin ${id}${where}.`,
          json: { plugin: { id, enabled, ...(project !== undefined && { project }) } },
        }
      }).pipe(Effect.catchTag("RpcClientError", Effect.die)),
  }
}

export const pluginDisable = setEnabledCommand(false)
export const pluginEnable = setEnabledCommand(true)
