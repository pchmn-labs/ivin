import { Effect, Layer } from "effect"
import { PluginBridge } from "../../plugin/usecases/plugin-bridge.ts"
import { SessionTabs } from "../../session/usecases/session-tabs.ts"
import { removeTab } from "./remove-tab.ts"
import { TabStore } from "./tab-store.ts"

export const layerSessionTabs = Layer.effect(SessionTabs)(
  Effect.gen(function* () {
    const tabs = yield* TabStore
    const bridge = yield* PluginBridge
    return {
      remove: (sessionId) =>
        removeTab(sessionId).pipe(
          Effect.asVoid,
          Effect.provideService(TabStore, tabs),
          Effect.provideService(PluginBridge, bridge),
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
