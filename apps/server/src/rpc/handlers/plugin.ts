import { type CallFailed, PluginRpcs } from "@ivin/contracts/plugin"
import type { MethodCaller } from "@ivin/plugin-api/server"
import { Effect, Layer, type Schema, SubscriptionRef } from "effect"
import { layerSqlitePluginStorage } from "../../modules/plugin/adapters/sqlite-plugin-storage.ts"
import { layerSqliteExternalPluginTrust } from "../../modules/plugin/adapters/sqlite-external-plugin-trust.ts"
import { layerSqliteProjectPluginTrust } from "../../modules/plugin/adapters/sqlite-project-plugin-trust.ts"
import { checkPlugin } from "../../modules/plugin/usecases/check-plugin.ts"
import { createPlugin } from "../../modules/plugin/usecases/create-plugin.ts"
import { fetchForUiHalf } from "../../modules/plugin/usecases/fetch.ts"
import { listPluginStatus } from "../../modules/plugin/usecases/list-plugin-status.ts"
import { installExternalPlugin } from "../../modules/plugin/usecases/install-external-plugin.ts"
import { lockPlugin } from "../../modules/plugin/usecases/lock-plugin.ts"
import { markProjectChangesSeen } from "../../modules/plugin/usecases/mark-project-changes-seen.ts"
import { layerPluginBridge, PluginBridge } from "../../modules/plugin/usecases/plugin-bridge.ts"
import { layerPluginReloads } from "../../modules/plugin/usecases/plugin-reloads.ts"
import { watchPluginsOnlyIn } from "../../modules/plugin/usecases/plugins-only-in.ts"
import { layerProjectPluginLock } from "../../modules/plugin/usecases/project-plugin-lock.ts"
import { layerProjectPluginUpdates } from "../../modules/plugin/usecases/project-plugin-updates.ts"
import { readPluginLog } from "../../modules/plugin/usecases/read-plugin-log.ts"
import { reloadPlugin } from "../../modules/plugin/usecases/reload-plugin.ts"
import { reportPluginFailure } from "../../modules/plugin/usecases/report-plugin-failure.ts"
import { pluginSpec } from "../../modules/plugin/usecases/plugin-spec.ts"
import {
  layerSlotContributions,
  SlotContributions,
} from "../../modules/plugin/usecases/slot-contributions.ts"
import { layerServerHalves } from "../../modules/plugin/usecases/server-halves.ts"
import { setPluginEnabled } from "../../modules/plugin/usecases/set-plugin-enabled.ts"
import { setProjectFullTrust } from "../../modules/plugin/usecases/set-project-full-trust.ts"
import { trustExternalPlugin } from "../../modules/plugin/usecases/trust-external-plugin.ts"
import { trustProjectPlugin } from "../../modules/plugin/usecases/trust-project-plugin.ts"
import { uninstallExternalPlugin } from "../../modules/plugin/usecases/uninstall-external-plugin.ts"
import { updateExternalPlugin } from "../../modules/plugin/usecases/update-external-plugin.ts"
import { layerUiHalfPermissions } from "../../modules/plugin/usecases/ui-half-permissions.ts"
import { layerNoWebPageDriver } from "../../modules/plugin/usecases/web-page-driver.ts"
import { watchExternalPlugins } from "../../modules/plugin/usecases/watch-external-plugins.ts"
import { watchBuiltinPlugins } from "../../modules/plugin/usecases/watch-builtin-plugins.ts"
import { watchPlugins } from "../../modules/plugin/usecases/watch-plugins.ts"
import { watchProjectPlugins } from "../../modules/plugin/usecases/watch-project-plugins.ts"
import { PluginMiniAppCommands } from "../plugin-mini-app-commands.ts"
import {
  agentInstructionsForSession,
  checkToolInSession,
  methodsForSession,
} from "../plugin-session-scope.ts"
import { logFailures } from "./log-failures.ts"

export const layerPluginAdapters = Layer.mergeAll(
  layerPluginBridge,
  layerNoWebPageDriver,
  layerSqlitePluginStorage,
  layerSqliteProjectPluginTrust,
  layerSqliteExternalPluginTrust,
)

export const layerPluginState = Layer.mergeAll(
  layerServerHalves,
  layerPluginReloads,
  layerProjectPluginUpdates,
  layerProjectPluginLock,
  layerUiHalfPermissions,
  layerSlotContributions,
)

export const layerPluginDomainServices = Layer.mergeAll(layerPluginAdapters, layerPluginState)

const isNotFound = ({ code }: CallFailed) => code === "not_found"

// A plugin's method, or the mini-app's command with that id.
const callAny = (id: string, args: Schema.Json, caller: MethodCaller) =>
  Effect.flatMap(PluginBridge, (bridge) => bridge.callMethod(id, args, caller)).pipe(
    Effect.catchIf(isNotFound, () =>
      Effect.flatMap(PluginMiniAppCommands, (channels) => channels.runCommand(id, args)),
    ),
  )

// Built once per connection, so a window's contributions go when its connection closes.
export const pluginHandlers = PluginRpcs.toLayer(
  Effect.gen(function* () {
    const windowContributions = yield* SlotContributions
    const window = {}
    yield* Effect.addFinalizer(() => windowContributions.forget(window))
    return logFailures(
      PluginRpcs.of({
        "plugin.list": () => watchPlugins,
        "plugin.listBuiltin": () => watchBuiltinPlugins,
        "plugin.reportFailure": ({ id, reason }) => reportPluginFailure(id, reason),
        "plugin.reportContributions": ({ contributions }) =>
          windowContributions.report(window, contributions),
        "plugin.spec": () => pluginSpec,
        "plugin.readLog": ({ id }) => readPluginLog(id),
        "plugin.status": () => listPluginStatus,
        "plugin.setEnabled": ({ id, enabled, project }) => setPluginEnabled(id, enabled, project),
        "plugin.onlyIn": () => watchPluginsOnlyIn,
        "plugin.projectPlugins": () => watchProjectPlugins,
        "plugin.trust": ({ project, id, hash }) => trustProjectPlugin(project, id, hash),
        "plugin.setFullTrust": ({ project, enabled }) => setProjectFullTrust(project, enabled),
        "plugin.markChangesSeen": ({ project }) => markProjectChangesSeen(project),
        "plugin.externalPlugins": () => watchExternalPlugins,
        "plugin.trustExternal": ({ id, hash }) => trustExternalPlugin(id, hash),
        "plugin.install": (request) => installExternalPlugin(request),
        "plugin.update": ({ id }) => updateExternalPlugin(id),
        "plugin.uninstall": ({ id }) => uninstallExternalPlugin(id),
        "plugin.lock": ({ id }) => lockPlugin(id),
        // A mini-app's commands that declare an `input` are agent tools too.
        "plugin.methods": ({ sessionId }) =>
          Effect.all([
            Effect.flatMap(PluginBridge, (bridge) => bridge.listMethods).pipe(
              Effect.flatMap((methods) => methodsForSession(methods, sessionId)),
            ),
            Effect.flatMap(PluginMiniAppCommands, (channels) => channels.tools(sessionId)),
          ]).pipe(Effect.map(([plugins, apps]) => [...plugins, ...apps])),
        "plugin.agentInstructions": ({ sessionId }) => agentInstructionsForSession(sessionId),
        "plugin.callMethod": ({ method, args }) => callAny(method, args, { kind: "window" }),
        "plugin.run": ({ method, args, sessionId }) =>
          callAny(method, args, { kind: "cli", sessionId: sessionId ?? null }),
        "plugin.callTool": ({ method, args, sessionId }) =>
          checkToolInSession(method, sessionId).pipe(
            Effect.andThen(
              Effect.flatMap(PluginBridge, (bridge) => bridge.callTool(method, args, sessionId)),
            ),
            Effect.catchIf(isNotFound, () =>
              Effect.flatMap(PluginMiniAppCommands, (channels) =>
                channels.callTool(method, args, sessionId),
              ),
            ),
          ),
        "plugin.fetch": ({ id, request }) => fetchForUiHalf(id, request),
        "plugin.setWindowVisible": ({ visible }) =>
          Effect.flatMap(PluginBridge, (bridge) =>
            SubscriptionRef.set(bridge.windowVisible, visible),
          ),
        "plugin.reload": ({ id }) => reloadPlugin(id),
        "plugin.check": ({ id }) => checkPlugin(id),
        "plugin.create": ({ id }) => createPlugin(id),
      }),
    )
  }),
)
