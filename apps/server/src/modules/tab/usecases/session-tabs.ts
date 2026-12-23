import { Effect, Layer } from "effect"
import { PluginBridge } from "../../plugin/usecases/plugin-bridge.ts"
import { SessionTabs } from "../../session/usecases/session-tabs.ts"
import { addTab } from "./add-tab.ts"
import { removeTab } from "./remove-tab.ts"
import { TabPushes } from "./tab-pushes.ts"
import { TabStore } from "./tab-store.ts"

export const layerSessionTabs = Layer.effect(SessionTabs)(
  Effect.gen(function* () {
    const tabs = yield* TabStore
    const bridge = yield* PluginBridge
    const pushes = yield* TabPushes
    return {
      remove: (sessionId) =>
        removeTab(sessionId).pipe(
          Effect.asVoid,
          Effect.provideService(TabStore, tabs),
          Effect.provideService(PluginBridge, bridge),
        ),
      openAfterParent: ({ id, projectPath }, parent, descendants) =>
        addTab(id, projectPath, {
          parentId: parent.id,
          parentTitle: parent.title,
          descendants,
        }).pipe(
          Effect.provideService(TabStore, tabs),
          Effect.provideService(PluginBridge, bridge),
          Effect.provideService(TabPushes, pushes),
        ),
      openSessionIds: (projectPath) =>
        tabs
          .listByProject(projectPath)
          .pipe(
            Effect.map((open) =>
              open.flatMap((tab) => (tab.kind === "session" ? [tab.sessionId] : [])),
            ),
          ),
    }
  }),
)
