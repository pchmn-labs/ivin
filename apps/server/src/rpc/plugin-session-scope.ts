import { CommandNotFound, isPluginOnIn, type PluginCommand } from "@ivin/contracts/plugin"
import { Effect } from "effect"
import { PluginBridge } from "../modules/plugin/usecases/plugin-bridge.ts"
import { pluginsOnlyIn } from "../modules/plugin/usecases/plugins-only-in.ts"
import { SessionStore } from "../modules/session/usecases/session-store.ts"

// A session ivin no longer has gets only the plugins on in every project.
const onInSession = (sessionId: string) =>
  Effect.gen(function* () {
    const session = yield* (yield* SessionStore).findById(sessionId)
    const onlyIn = yield* pluginsOnlyIn
    return (pluginId: string) => isPluginOnIn(onlyIn, pluginId, session?.projectPath ?? null)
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
