import { MiniAppRpcs } from "@ivin/contracts/mini-app"
import { Effect, Stream } from "effect"
import { layerSqliteMiniAppTrust } from "../../modules/mini-app/adapters/sqlite-mini-app-trust.ts"
import { MiniAppChannels } from "../../modules/mini-app/usecases/mini-app-channels.ts"
import { MiniApps } from "../../modules/mini-app/usecases/mini-apps.ts"

export const layerMiniAppAdapters = layerSqliteMiniAppTrust

export const miniAppHandlers = MiniAppRpcs.of({
  "miniApp.watch": ({ projectPath }) =>
    Stream.unwrap(Effect.map(MiniApps, (apps) => apps.watch(projectPath))),
  "miniApp.list": ({ folder }) => Effect.flatMap(MiniApps, (apps) => apps.list(folder)),
  "miniApp.appsFolder": ({ folder }) => Effect.flatMap(MiniApps, (apps) => apps.appsFolder(folder)),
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
  "miniApp.trust": ({ appId, hash }) => Effect.flatMap(MiniApps, (apps) => apps.trust(appId, hash)),
  "miniApp.startEdit": ({ appId, sessionId }) =>
    Effect.flatMap(MiniApps, (apps) => apps.startEdit(appId, sessionId)),
  "miniApp.commands": () =>
    Stream.unwrap(Effect.map(MiniAppChannels, (channels) => channels.commands)),
  "miniApp.runCommand": ({ command, args, projectPath }) =>
    Effect.flatMap(MiniAppChannels, (channels) => channels.runCommand(command, args, projectPath)),
  "miniApp.windowRequests": () =>
    Stream.unwrap(Effect.map(MiniAppChannels, (channels) => channels.windowRequests)),
  "miniApp.setTheme": ({ theme }) =>
    Effect.flatMap(MiniAppChannels, (channels) => channels.setTheme(theme)),
})
