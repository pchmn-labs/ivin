import { PluginRpcs } from "@ivin/contracts/plugin"
import { Effect, Layer, SubscriptionRef } from "effect"
import { layerSqlitePluginStorage } from "../../modules/plugin/adapters/sqlite-plugin-storage.ts"
import { layerSqliteProjectPluginTrust } from "../../modules/plugin/adapters/sqlite-project-plugin-trust.ts"
import { MiniAppChannels } from "../../modules/mini-app/usecases/mini-app-channels.ts"
import { checkPlugin } from "../../modules/plugin/usecases/check-plugin.ts"
import { createPlugin } from "../../modules/plugin/usecases/create-plugin.ts"
import { fetchForUiHalf } from "../../modules/plugin/usecases/fetch.ts"
import { listBuiltinPlugins } from "../../modules/plugin/usecases/list-builtin-plugins.ts"
import { listPluginStatus } from "../../modules/plugin/usecases/list-plugin-status.ts"
import { lockPlugin } from "../../modules/plugin/usecases/lock-plugin.ts"
import { markProjectChangesSeen } from "../../modules/plugin/usecases/mark-project-changes-seen.ts"
import { layerPluginBridge, PluginBridge } from "../../modules/plugin/usecases/plugin-bridge.ts"
import { watchPluginsOnlyIn } from "../../modules/plugin/usecases/plugins-only-in.ts"
import { readPluginLog } from "../../modules/plugin/usecases/read-plugin-log.ts"
import { reloadPlugin } from "../../modules/plugin/usecases/reload-plugin.ts"
import { reportPluginFailure } from "../../modules/plugin/usecases/report-plugin-failure.ts"
import { setPluginEnabled } from "../../modules/plugin/usecases/set-plugin-enabled.ts"
import { setProjectFullTrust } from "../../modules/plugin/usecases/set-project-full-trust.ts"
import { trustProjectPlugin } from "../../modules/plugin/usecases/trust-project-plugin.ts"
import { watchPlugins } from "../../modules/plugin/usecases/watch-plugins.ts"
import { watchProjectPlugins } from "../../modules/plugin/usecases/watch-project-plugins.ts"
import { checkToolInSession, commandsForSession } from "../plugin-session-scope.ts"

export const layerPluginAdapters = Layer.mergeAll(
  layerPluginBridge,
  layerSqlitePluginStorage,
  layerSqliteProjectPluginTrust,
)

export const pluginHandlers = PluginRpcs.of({
  "plugin.list": () => watchPlugins,
  "plugin.listBuiltin": () => listBuiltinPlugins,
  "plugin.reportFailure": ({ id, reason }) => reportPluginFailure(id, reason),
  "plugin.readLog": ({ id }) => readPluginLog(id),
  "plugin.status": () => listPluginStatus,
  "plugin.setEnabled": ({ id, enabled, project }) => setPluginEnabled(id, enabled, project),
  "plugin.onlyIn": () => watchPluginsOnlyIn,
  "plugin.projectPlugins": () => watchProjectPlugins,
  "plugin.trust": ({ project, id, hash }) => trustProjectPlugin(project, id, hash),
  "plugin.setFullTrust": ({ project, enabled }) => setProjectFullTrust(project, enabled),
  "plugin.markChangesSeen": ({ project }) => markProjectChangesSeen(project),
  "plugin.lock": ({ id }) => lockPlugin(id),
  // A mini-app's commands that declare an `input` are agent tools too.
  "plugin.commands": ({ sessionId }) =>
    Effect.all([
      Effect.flatMap(PluginBridge, (bridge) => bridge.listCommands).pipe(
        Effect.flatMap((commands) => commandsForSession(commands, sessionId)),
      ),
      Effect.flatMap(MiniAppChannels, (channels) => channels.tools(sessionId)),
    ]).pipe(
      Effect.map(([plugins, apps]) => {
        // `plugin.callTool` tries a plugin's tool first.
        const pluginTools = new Set(
          plugins.flatMap(({ command, input }) => (input === undefined ? [] : [command])),
        )
        return [...plugins, ...apps.filter(({ command }) => !pluginTools.has(command))]
      }),
    ),
  // A mini-app's command when no plugin registered one with that id.
  "plugin.run": ({ command, args, sessionId }) =>
    Effect.flatMap(PluginBridge, (bridge) =>
      bridge.runCommand(command, args, sessionId ?? null),
    ).pipe(
      Effect.catchTag("CommandNotFound", (notFound) =>
        Effect.flatMap(MiniAppChannels, (channels) => channels.runCommand(command, args)).pipe(
          Effect.catchTag("CommandNotFound", () => Effect.fail(notFound)),
        ),
      ),
    ),
  "plugin.callTool": ({ command, args, sessionId }) =>
    checkToolInSession(command, sessionId)
      .pipe(
        Effect.andThen(
          Effect.flatMap(PluginBridge, (bridge) => bridge.callTool(command, args, sessionId)),
        ),
      )
      .pipe(
        Effect.catchTag("CommandNotFound", (notFound) =>
          Effect.flatMap(MiniAppChannels, (channels) =>
            channels.callTool(command, args, sessionId),
          ).pipe(Effect.catchTag("CommandNotFound", () => Effect.fail(notFound))),
        ),
      ),
  "plugin.fetch": ({ id, request }) => fetchForUiHalf(id, request),
  "plugin.setWindowVisible": ({ visible }) =>
    Effect.flatMap(PluginBridge, (bridge) => SubscriptionRef.set(bridge.windowVisible, visible)),
  "plugin.reload": ({ id }) => reloadPlugin(id),
  "plugin.check": ({ id }) => checkPlugin(id),
  "plugin.create": ({ id }) => createPlugin(id),
})
