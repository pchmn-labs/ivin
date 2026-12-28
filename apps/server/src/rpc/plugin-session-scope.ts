import { callNotFound, isPluginOnIn, type PluginMethod } from "@ivin/contracts/plugin"
import { Context, Effect } from "effect"
import { composeInstructions } from "../modules/plugin/rules/agent-instructions.ts"
import { listAgentInstructions } from "../modules/plugin/usecases/list-agent-instructions.ts"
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

export const methodsForSession = (
  methods: ReadonlyArray<PluginMethod>,
  sessionId: string | undefined,
) =>
  sessionId === undefined
    ? Effect.succeed(methods)
    : Effect.map(onInSession(sessionId), (isOn) => methods.filter(({ plugin }) => isOn(plugin)))

export const agentInstructionsForSession = (sessionId: string) =>
  Effect.gen(function* () {
    const isOn = yield* onInSession(sessionId)
    const plugins = (yield* listAgentInstructions).filter(({ id }) => isOn(id))
    const { text, leftOut } = composeInstructions(plugins)
    if (leftOut.length > 0)
      yield* Effect.logWarning(
        `the agent of session ${sessionId} starts without the instructions of these plugins, which do not fit: ${leftOut.join(", ")}`,
      )
    return text
  })

// A tool of a plugin off in the session's project is refused as if it did not exist.
export const checkToolInSession = (method: string, sessionId: string) =>
  Effect.gen(function* () {
    const listed = yield* Effect.flatMap(PluginBridge, (bridge) => bridge.listMethods)
    const owner = listed.find((item) => item.method === method)
    if (owner === undefined) return
    if (!(yield* onInSession(sessionId))(owner.plugin)) {
      return yield* callNotFound(method)
    }
  })
