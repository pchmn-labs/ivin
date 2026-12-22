import { Layer } from "effect"
import {
  layerNoWebPageDriver,
  type WebPageDriver,
} from "../../modules/plugin/usecases/web-page-driver.ts"
import { layerFirstMessageReading } from "../../modules/session/usecases/first-message-reading.ts"
import { layerSessionFeed } from "../../modules/session/usecases/session-feed.ts"
import { layerSessionRuns } from "../../modules/session/usecases/session-runs.ts"
import { layerSessionMessageGrants } from "../../modules/session/usecases/session-message-grants.ts"
import { layerWorktreeCleanup } from "../../modules/session/usecases/worktree-cleanup.ts"
import { layerPluginProjects } from "../plugin-projects.ts"
import { layerPluginServices } from "../plugin-services.ts"
import { layerPluginSessionProject } from "../plugin-session-project.ts"
import { layerPluginSettingDeclarations } from "../plugin-setting-declarations.ts"
import { layerAnnotationServices } from "./annotation.ts"
import { layerFileOnlyServices } from "./file.ts"
import { layerLanguageServerServices } from "./language-server.ts"
import { layerMiniAppConnectServices, layerMiniAppCore } from "./mini-app.ts"
import { layerOnboardingServices } from "./onboarding.ts"
import { layerPluginAdapters, layerPluginState } from "./plugin.ts"
import { layerProjectServices } from "./project.ts"
import { layerReviewCommentServices } from "./review-comment.ts"
import { layerServerServices } from "./server.ts"
import { layerSessionAdapters } from "./session.ts"
import { layerSettingServices } from "./setting.ts"
import { layerTabAdapters, layerTabAfterSession, layerTabBase } from "./tab.ts"
import { layerTerminalServices } from "./terminal.ts"
import { layerTranscriptServices } from "./transcript.ts"
import { layerWorktreeServices } from "./worktree.ts"

export const layerServicesWith = (
  sessionRuns: typeof layerSessionRuns,
  webPageDriver: Layer.Layer<WebPageDriver> = layerNoWebPageDriver,
) =>
  // Above the first message reading, which a session created for a plugin or a mini-app uses.
  layerMiniAppConnectServices.pipe(
    Layer.provideMerge(layerPluginServices),
    Layer.provideMerge(Layer.merge(layerServicesBelowPlugins(sessionRuns), webPageDriver)),
  )

const layerServicesBelowPlugins = (sessionRuns: typeof layerSessionRuns) =>
  Layer.mergeAll(layerTabAfterSession, layerFirstMessageReading, layerPluginState).pipe(
    Layer.provideMerge(layerWorktreeCleanup),
    // Below the tabs, whose closing stops the language servers only their sessions used.
    Layer.provideMerge(layerLanguageServerServices),
    Layer.provideMerge(layerTabBase),
    Layer.provideMerge(sessionRuns),
    Layer.provideMerge(layerSessionMessageGrants),
    // Below the session runs, which read its session port when an agent moves into a worktree.
    Layer.provideMerge(layerMiniAppCore),
    Layer.provideMerge(layerServerServices),
    Layer.provideMerge(layerSettingServices),
    Layer.provideMerge(layerPluginSettingDeclarations),
    Layer.provideMerge(layerPluginProjects),
    Layer.provideMerge(layerSessionFeed),
    Layer.provideMerge(layerPluginSessionProject),
    Layer.provideMerge(layerFileOnlyServices),
    Layer.provideMerge(layerWorktreeServices),
    Layer.provideMerge(layerTerminalServices),
    Layer.provideMerge(
      Layer.mergeAll(
        layerSessionAdapters,
        layerTabAdapters,
        layerTranscriptServices,
        layerAnnotationServices,
        layerReviewCommentServices,
        layerPluginAdapters,
        layerOnboardingServices,
      ),
    ),
    Layer.provideMerge(layerProjectServices),
  )

export const layerServices = layerServicesWith(layerSessionRuns)
