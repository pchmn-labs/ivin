import { Effect, Layer } from "effect"
import { layerFsTsgoFinder } from "../../modules/language-server/adapters/fs-tsgo-finder.ts"
import { layerChildProcessLauncher } from "../../modules/language-server/adapters/child-process-launcher.ts"
import { layerLanguageServers } from "../../modules/language-server/usecases/language-servers.ts"
import { layerChangeFeed } from "../../modules/file/usecases/change-feed.ts"
import { layerFileListPorts } from "../../modules/file/usecases/file-list-ports.ts"
import { layerCommittedListings } from "../../modules/file/usecases/list-committed-changes.ts"
import { layerSharedFolderWatch } from "../../modules/file/usecases/shared-folder-watch.ts"
import { MiniAppChannels } from "../../modules/mini-app/usecases/mini-app-channels.ts"
import { layerMiniAppsWithSessionPort } from "../../modules/mini-app/usecases/mini-apps.ts"
import { layerProjectPluginLock } from "../../modules/plugin/usecases/project-plugin-lock.ts"
import { layerPluginReloads } from "../../modules/plugin/usecases/plugin-reloads.ts"
import { PluginServices } from "../../modules/plugin/usecases/plugin-services.ts"
import { layerProjectPluginUpdates } from "../../modules/plugin/usecases/project-plugin-updates.ts"
import { layerServerHalves } from "../../modules/plugin/usecases/server-halves.ts"
import { layerUiHalfPermissions } from "../../modules/plugin/usecases/ui-half-permissions.ts"
import { layerFsProjectIconFiles } from "../../modules/project/adapters/fs-project-icon-files.ts"
import { layerFsProjectTrust } from "../../modules/project/adapters/fs-project-trust.ts"
import { layerSqliteProjectStore } from "../../modules/project/adapters/sqlite-project-store.ts"
import { layerSqliteOnboardingStore } from "../../modules/onboarding/adapters/sqlite-onboarding-store.ts"
import { layerFirstMessageReading } from "../../modules/session/usecases/first-message-reading.ts"
import { layerSessionFeed } from "../../modules/session/usecases/session-feed.ts"
import { layerSessionRuns } from "../../modules/session/usecases/session-runs.ts"
import { layerWorktreeCleanup } from "../../modules/session/usecases/worktree-cleanup.ts"
import { layerCurrentSettings } from "../../modules/setting/usecases/current-settings.ts"
import { layerUnrestoredSubViewsDropped } from "../../modules/tab/usecases/drop-unrestored-sub-views.ts"
import { layerImageCompression } from "../../modules/tab/usecases/image-compression.ts"
import { layerProjectTabs } from "../../modules/tab/usecases/project-tabs.ts"
import { layerSessionTabs } from "../../modules/tab/usecases/session-tabs.ts"
import { layerSessionsWithTab } from "../../modules/tab/usecases/sessions-with-tab.ts"
import { layerTerminalPorts } from "../../modules/terminal/usecases/terminal-ports.ts"
import { layerOriginFetch } from "../../modules/worktree/usecases/origin-fetch.ts"
import { layerLanguageServerFiles } from "../language-server-files.ts"
import { layerPluginProjects } from "../plugin-projects.ts"
import { layerPluginServices } from "../plugin-services.ts"
import { layerPluginSettingDeclarations } from "../plugin-setting-declarations.ts"
import { layerAnnotationAdapters } from "./annotation.ts"
import { layerFileAdapters } from "./file.ts"
import { layerMiniAppAdapters } from "./mini-app.ts"
import { layerPluginAdapters } from "./plugin.ts"
import { layerReviewCommentAdapters } from "./review-comment.ts"
import { layerSessionAdapters } from "./session.ts"
import { layerTabAdapters } from "./tab.ts"
import { layerTerminalAdapters } from "./terminal.ts"
import { layerTranscriptAdapters } from "./transcript.ts"
import { layerWorktreeAdapters } from "./worktree.ts"

// The mini-app channels sit below the session runs, so they reach these services once built.
const layerMiniAppServices = Layer.effectDiscard(
  Effect.gen(function* () {
    const channels = yield* MiniAppChannels
    channels.connect(yield* PluginServices)
  }),
)

export const layerServicesWith = (sessionRuns: typeof layerSessionRuns) =>
  // Above the first message reading, which a session created for a plugin or a mini-app uses.
  layerMiniAppServices.pipe(
    Layer.provideMerge(layerPluginServices),
    Layer.provideMerge(layerServicesBelowPlugins(sessionRuns)),
  )

const layerServicesBelowPlugins = (sessionRuns: typeof layerSessionRuns) =>
  Layer.mergeAll(
    layerProjectTabs,
    layerFirstMessageReading,
    layerUnrestoredSubViewsDropped,
    layerServerHalves,
    layerPluginReloads,
    layerProjectPluginUpdates,
    layerProjectPluginLock,
    layerUiHalfPermissions,
    layerLanguageServers,
  ).pipe(
    Layer.provideMerge(Layer.mergeAll(layerWorktreeCleanup, layerImageCompression)),
    Layer.provideMerge(Layer.mergeAll(layerSessionTabs, layerSessionsWithTab)),
    Layer.provideMerge(sessionRuns),
    // Below the session runs, which read its session port when an agent moves into a worktree.
    Layer.provideMerge(layerMiniAppsWithSessionPort),
    Layer.provideMerge(layerCurrentSettings),
    Layer.provideMerge(layerPluginSettingDeclarations),
    Layer.provideMerge(layerPluginProjects),
    Layer.provideMerge(layerSessionFeed),
    Layer.provideMerge(layerOriginFetch),
    Layer.provideMerge(
      Layer.mergeAll(layerLanguageServerFiles, layerFsTsgoFinder, layerChildProcessLauncher),
    ),
    Layer.provideMerge(layerFileListPorts),
    Layer.provideMerge(Layer.mergeAll(layerChangeFeed, layerCommittedListings)),
    Layer.provideMerge(layerSharedFolderWatch),
    Layer.provideMerge(layerTerminalPorts),
    Layer.provideMerge(
      Layer.mergeAll(
        layerWorktreeAdapters,
        layerTerminalAdapters,
        layerFileAdapters,
        layerSessionAdapters,
        layerTabAdapters,
        layerTranscriptAdapters,
        layerAnnotationAdapters,
        layerReviewCommentAdapters,
        layerPluginAdapters,
        layerMiniAppAdapters,
      ),
    ),
    Layer.provideMerge(layerFsProjectTrust),
    Layer.provideMerge(layerSqliteProjectStore),
    Layer.provideMerge(layerSqliteOnboardingStore),
    Layer.provideMerge(layerFsProjectIconFiles),
  )

export const layerServices = layerServicesWith(layerSessionRuns)
