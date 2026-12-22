import { MiniAppRpcs, type MiniApps as MiniAppsSnapshot } from "@ivin/contracts/mini-app"
import { Effect, Layer, Stream } from "effect"
import { layerSqliteMiniAppTrust } from "../../modules/mini-app/adapters/sqlite-mini-app-trust.ts"
import { MiniAppChannels } from "../../modules/mini-app/usecases/mini-app-channels.ts"
import {
  layerMiniAppsWithSessionPort,
  MiniApps,
} from "../../modules/mini-app/usecases/mini-apps.ts"
import { describeMethods } from "../../modules/plugin/usecases/describe-methods.ts"
import { PluginServices } from "../../modules/plugin/usecases/plugin-services.ts"
import { PluginMiniAppCommands } from "../plugin-mini-app-commands.ts"
import { layerPluginServices } from "../plugin-services.ts"
import { logFailures } from "./log-failures.ts"
import { layerPluginDomainServices } from "./plugin.ts"
import { layerProjectServices } from "./project.ts"
import { layerSessionAdapters } from "./session.ts"
import { layerTabAdapters, layerTabServices } from "./tab.ts"

export const layerMiniAppAdapters = layerSqliteMiniAppTrust

export const layerPluginMiniAppCommands = Layer.effect(PluginMiniAppCommands)(
  Effect.map(MiniAppChannels, (channels) => ({
    tools: channels.tools,
    runCommand: (command, args) => channels.runCommand(command, args),
    callTool: channels.callTool,
  })),
)

// The mini-app channels sit below the session runs, so they reach these services once built.
export const layerMiniAppConnectServices = Layer.effectDiscard(
  Effect.gen(function* () {
    const channels = yield* MiniAppChannels
    channels.connect(yield* PluginServices)
  }),
)

export const layerMiniAppCore = layerPluginMiniAppCommands.pipe(
  Layer.provideMerge(layerMiniAppsWithSessionPort),
  Layer.provideMerge(layerMiniAppAdapters),
)

export const layerMiniAppServices = layerMiniAppConnectServices.pipe(
  Layer.provideMerge(layerPluginServices),
  Layer.provideMerge(layerTabServices),
  Layer.provideMerge(layerMiniAppCore),
  Layer.provideMerge(
    Layer.mergeAll(
      layerSessionAdapters,
      layerTabAdapters,
      layerPluginDomainServices,
      layerProjectServices,
    ),
  ),
)

const withMethodDescriptions = (listed: MiniAppsSnapshot) =>
  Effect.map(
    describeMethods(listed.apps, ({ methods }) => methods),
    (apps) => ({ ...listed, apps }),
  )

export const miniAppHandlers = MiniAppRpcs.toLayer(
  logFailures(
    MiniAppRpcs.of({
      "miniApp.watch": ({ projectPath }) =>
        Stream.unwrap(Effect.map(MiniApps, (apps) => apps.watch(projectPath))).pipe(
          Stream.mapEffect(withMethodDescriptions),
          Stream.changesWith((a, b) => JSON.stringify(a) === JSON.stringify(b)),
        ),
      "miniApp.list": ({ folder }) =>
        Effect.flatMap(MiniApps, (apps) => apps.list(folder)).pipe(
          Effect.flatMap(withMethodDescriptions),
        ),
      "miniApp.appsFolder": ({ folder }) =>
        Effect.flatMap(MiniApps, (apps) => apps.appsFolder(folder)),
      "miniApp.start": ({ appId, folder, projectPath }) =>
        Effect.flatMap(MiniApps, (apps) => apps.start(appId, folder, projectPath)),
      "miniApp.stop": ({ appId, folder, projectPath }) =>
        Effect.flatMap(MiniApps, (apps) => apps.stop(appId, folder, projectPath)),
      "miniApp.restart": ({ appId, folder, projectPath }) =>
        Effect.flatMap(MiniApps, (apps) => apps.restart(appId, folder, projectPath)),
      "miniApp.attach": ({ appId, folder, projectPath }) =>
        Stream.unwrap(Effect.map(MiniApps, (apps) => apps.attach(appId, folder, projectPath))),
      "miniApp.output": ({ appId, folder, projectPath }) =>
        Stream.unwrap(Effect.map(MiniApps, (apps) => apps.output(appId, folder, projectPath))),
      "miniApp.trust": ({ appId, hash }) =>
        Effect.flatMap(MiniApps, (apps) => apps.trust(appId, hash)),
      "miniApp.startEdit": ({ appId, sessionId }) =>
        Effect.flatMap(MiniApps, (apps) => apps.startEdit(appId, sessionId)),
      "miniApp.commands": () =>
        Stream.unwrap(Effect.map(MiniAppChannels, (channels) => channels.commands)),
      "miniApp.runCommand": ({ command, args, projectPath }) =>
        Effect.flatMap(MiniAppChannels, (channels) =>
          channels.runCommand(command, args, projectPath),
        ),
      "miniApp.windowRequests": () =>
        Stream.unwrap(Effect.map(MiniAppChannels, (channels) => channels.windowRequests)),
      "miniApp.setTheme": ({ theme }) =>
        Effect.flatMap(MiniAppChannels, (channels) => channels.setTheme(theme)),
    }),
  ),
)
