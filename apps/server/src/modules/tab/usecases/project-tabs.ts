import { Effect, Layer } from "effect"
import { ProjectTabs } from "../../project/usecases/project-tabs.ts"
import type { SessionFeed } from "../../session/usecases/session-feed.ts"
import type { SessionRuns } from "../../session/usecases/session-runs.ts"
import type { SessionStore } from "../../session/usecases/session-store.ts"
import type { SessionLanguageServers } from "../../session/usecases/session-language-servers.ts"
import type { SessionTerminals } from "../../session/usecases/session-terminals.ts"
import type { WorktreeCleanup } from "../../session/usecases/worktree-cleanup.ts"
import type { CurrentSettings } from "../../setting/usecases/current-settings.ts"
import { afterTabsClosed } from "./after-tabs-closed.ts"
import type { ImageCompression } from "./image-compression.ts"
import type { PluginBridge } from "../../plugin/usecases/plugin-bridge.ts"
import { publishTabEvent } from "./publish-tab-event.ts"
import { TabStore } from "./tab-store.ts"

export const layerProjectTabs = Layer.effect(ProjectTabs)(
  Effect.gen(function* () {
    const context = yield* Effect.context<
      | CurrentSettings
      | ImageCompression
      | PluginBridge
      | SessionFeed
      | SessionRuns
      | SessionStore
      | SessionTerminals
      | SessionLanguageServers
      | TabStore
      | WorktreeCleanup
    >()
    return {
      closeAll: (projectPath) =>
        Effect.gen(function* () {
          const tabs = yield* TabStore
          const open = yield* tabs.listByProject(projectPath)
          const closing = open.flatMap((tab) => (tab.kind === "session" ? [tab.sessionId] : []))
          yield* tabs.removeByProject(projectPath)
          yield* Effect.forEach(open, (tab) => publishTabEvent("tab.closed", tab), {
            discard: true,
          })
          yield* afterTabsClosed(projectPath, closing)
        }).pipe(Effect.provideContext(context)),
    }
  }),
)
