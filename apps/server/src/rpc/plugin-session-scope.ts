import { CommandNotFound, isPluginOnIn, type PluginCommand } from "@ivin/contracts/plugin"
import { Context, Effect } from "effect"
import { PluginBridge } from "../modules/plugin/usecases/plugin-bridge.ts"
import { pluginsOnlyIn } from "../modules/plugin/usecases/plugins-only-in.ts"

// Provided by the session slice; without sessions, every session id resolves to no project.
export const PluginSessionProject = Context.Reference<
  (sessionId: string) => Effect.Effect<string | null>
>("ivin/server/PluginSessionProject", {
  defaultValue: () => () => Effect.succeed(null),
})

// A session ivin no longer has gets only the plugins on in every project.
const onInSession = (sessionId: string) =>
  Effect.gen(function* () {
    const projectPath = yield* (yield* PluginSessionProject)(sessionId)
    const onlyIn = yield* pluginsOnlyIn
    return (pluginId: string) => isPluginOnIn(onlyIn, pluginId, projectPath)
  })

export const commandsForSession = (
  commands: ReadonlyArray<PluginCommand>,
  sessionId: string | undefined,
) =>
  sessionId === undefined
    ? Effect.succeed(commands)
    : Effect.map(onInSession(sessionId), (isOn) => commands.filter(({ plugin }) => isOn(plugin)))

// A tool of a plugin off in the session's project is refused as if it did not exist.
export const checkToolInSession = (command: string, sessionId: string) =>
  Effect.gen(function* () {
    const listed = yield* Effect.flatMap(PluginBridge, (bridge) => bridge.listCommands)
    const owner = listed.find((item) => item.command === command)
    if (owner === undefined) return
    if (!(yield* onInSession(sessionId))(owner.plugin)) {
      return yield* new CommandNotFound({ command })
    }
  })
