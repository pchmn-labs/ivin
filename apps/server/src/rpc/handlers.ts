import { Rpcs } from "@ivin/contracts/rpcs"
import { Effect, Layer, Stream, SubscriptionRef } from "effect"
import { layerSqliteAnnotationStore } from "../modules/annotation/adapters/sqlite-annotation-store.ts"
import { addAnnotation } from "../modules/annotation/usecases/add-annotation.ts"
import { layerAnnotationFeed } from "../modules/annotation/usecases/annotation-feed.ts"
import { listAnnotations } from "../modules/annotation/usecases/list-annotations.ts"
import { removeAnnotation } from "../modules/annotation/usecases/remove-annotation.ts"
import { watchAnnotations } from "../modules/annotation/usecases/watch-annotations.ts"
import { layerSqliteReviewCommentStore } from "../modules/review-comment/adapters/sqlite-review-comment-store.ts"
import { addReviewComment } from "../modules/review-comment/usecases/add-review-comment.ts"
import { clearReviewComments } from "../modules/review-comment/usecases/clear-review-comments.ts"
import { listReviewComments } from "../modules/review-comment/usecases/list-review-comments.ts"
import { removeReviewComment } from "../modules/review-comment/usecases/remove-review-comment.ts"
import { layerReviewCommentFeed } from "../modules/review-comment/usecases/review-comment-feed.ts"
import { updateReviewComment } from "../modules/review-comment/usecases/update-review-comment.ts"
import { watchReviewComments } from "../modules/review-comment/usecases/watch-review-comments.ts"
import { getShellInstall } from "../modules/cli/usecases/get-shell-install.ts"
import { installInShell } from "../modules/cli/usecases/install-in-shell.ts"
import { layerFsFileReader } from "../modules/file/adapters/fs-file-reader.ts"
import { layerSignedFileUrls } from "../modules/file/adapters/signed-file-urls.ts"
import { layerFsFileEntries } from "../modules/file/adapters/fs-file-entries.ts"
import { layerFsFileWriter } from "../modules/file/adapters/fs-file-writer.ts"
import { layerFsFolderReader } from "../modules/file/adapters/fs-folder-reader.ts"
import { layerFsFolderWatcher } from "../modules/file/adapters/fs-folder-watcher.ts"
import { listBrowsableFolders } from "../modules/file/usecases/list-browsable-folders.ts"
import { fileExists } from "../modules/file/usecases/file-exists.ts"
import { listFiles } from "../modules/file/usecases/list-files.ts"
import { readGitStatus } from "../modules/file/usecases/read-git-status.ts"
import { layerSharedFolderWatch } from "../modules/file/usecases/shared-folder-watch.ts"
import { layerChangeFeed } from "../modules/file/usecases/change-feed.ts"
import { layerFileListPorts } from "../modules/file/usecases/file-list-ports.ts"
import { watchFolder } from "../modules/file/usecases/watch-folder.ts"
import { searchText } from "../modules/file/usecases/search-text.ts"
import { listFolder } from "../modules/file/usecases/list-folder.ts"
import { listOutsideFolder } from "../modules/file/usecases/list-outside-folder.ts"
import { readFile } from "../modules/file/usecases/read-file.ts"
import { readOutsideFile } from "../modules/file/usecases/read-outside-file.ts"
import { listChanges } from "../modules/file/usecases/list-changes.ts"
import { readDiff } from "../modules/file/usecases/read-diff.ts"
import {
  layerCommittedListings,
  listBaseBranches,
  listCommittedChanges,
} from "../modules/file/usecases/list-committed-changes.ts"
import { readCommittedDiff } from "../modules/file/usecases/read-committed-diff.ts"
import { discardChanges } from "../modules/file/usecases/discard-changes.ts"
import { copyEntry } from "../modules/file/usecases/copy-entry.ts"
import { createFile } from "../modules/file/usecases/create-file.ts"
import { createFolder } from "../modules/file/usecases/create-folder.ts"
import { moveEntry } from "../modules/file/usecases/move-entry.ts"
import { writeFile } from "../modules/file/usecases/write-file.ts"
import { logFailure } from "../modules/log/usecases/log-error.ts"
import { writeError } from "../modules/log/usecases/write-error.ts"
import { layerSqlitePluginStorage } from "../modules/plugin/adapters/sqlite-plugin-storage.ts"
import { layerPluginBridge, PluginBridge } from "../modules/plugin/usecases/plugin-bridge.ts"
import { PluginServices } from "../modules/plugin/usecases/plugin-services.ts"
import { layerPluginServices } from "./plugin-services.ts"
import { listPluginStatus } from "../modules/plugin/usecases/list-plugin-status.ts"
import { watchPluginsOnlyIn } from "../modules/plugin/usecases/plugins-only-in.ts"
import { checkToolInSession, commandsForSession } from "./plugin-session-scope.ts"
import { listBuiltinPlugins } from "../modules/plugin/usecases/list-builtin-plugins.ts"
import { watchPlugins } from "../modules/plugin/usecases/watch-plugins.ts"
import { layerServerHalves } from "../modules/plugin/usecases/server-halves.ts"
import { checkPlugin } from "../modules/plugin/usecases/check-plugin.ts"
import { createPlugin } from "../modules/plugin/usecases/create-plugin.ts"
import { lockPlugin } from "../modules/plugin/usecases/lock-plugin.ts"
import { layerPluginReloads } from "../modules/plugin/usecases/plugin-reloads.ts"
import { reloadPlugin } from "../modules/plugin/usecases/reload-plugin.ts"
import { layerSqliteProjectPluginTrust } from "../modules/plugin/adapters/sqlite-project-plugin-trust.ts"
import {
  layerProjectPluginUpdates,
  ProjectPluginUpdates,
} from "../modules/plugin/usecases/project-plugin-updates.ts"
import { setPluginEnabled } from "../modules/plugin/usecases/set-plugin-enabled.ts"
import { trustProjectPlugin } from "../modules/plugin/usecases/trust-project-plugin.ts"
import { setProjectFullTrust } from "../modules/plugin/usecases/set-project-full-trust.ts"
import { markProjectChangesSeen } from "../modules/plugin/usecases/mark-project-changes-seen.ts"
import { watchProjectPlugins } from "../modules/plugin/usecases/watch-project-plugins.ts"
import { layerProjectPluginLock } from "../modules/plugin/usecases/project-plugin-lock.ts"
import { readPluginLog } from "../modules/plugin/usecases/read-plugin-log.ts"
import { fetchForUiHalf } from "../modules/plugin/usecases/fetch.ts"
import { layerUiHalfPermissions } from "../modules/plugin/usecases/ui-half-permissions.ts"
import { reportPluginFailure } from "../modules/plugin/usecases/report-plugin-failure.ts"
import { editKeybindings } from "../modules/keybinding/usecases/edit-keybindings.ts"
import { watchKeybindings } from "../modules/keybinding/usecases/watch-keybindings.ts"
import { layerFsWorkingFolders } from "../modules/worktree/adapters/fs-working-folders.ts"
import { layerFsProjectTrust } from "../modules/project/adapters/fs-project-trust.ts"
import { layerFsProjectIconFiles } from "../modules/project/adapters/fs-project-icon-files.ts"
import { layerSqliteProjectStore } from "../modules/project/adapters/sqlite-project-store.ts"
import { closeProject } from "../modules/project/usecases/close-project.ts"
import { listProjects } from "../modules/project/usecases/list-projects.ts"
import { openProject } from "../modules/project/usecases/open-project.ts"
import { selectProject } from "../modules/project/usecases/select-project.ts"
import { getProjectIconImage } from "../modules/project/usecases/get-project-icon-image.ts"
import { setProjectIcon } from "../modules/project/usecases/set-project-icon.ts"
import { doctor } from "../modules/server/usecases/doctor.ts"
import {
  getProjectDefaults,
  setProjectDefaults,
} from "../modules/project/usecases/project-defaults.ts"
import { layerSqliteOnboardingStore } from "../modules/onboarding/adapters/sqlite-onboarding-store.ts"
import { finishOnboarding } from "../modules/onboarding/usecases/finish-onboarding.ts"
import { getOnboarding } from "../modules/onboarding/usecases/get-onboarding.ts"
import { listHarnesses } from "../modules/server/usecases/list-harnesses.ts"
import { getRunOptions } from "../modules/server/usecases/get-run-options.ts"
import { getVersion } from "../modules/server/usecases/get-version.ts"
import { getHomeFolder } from "../modules/server/usecases/get-home-folder.ts"
import { layerSqliteSessionStore } from "../modules/session/adapters/sqlite-session-store.ts"
import { archiveSession } from "../modules/session/usecases/archive-session.ts"
import { deleteSession } from "../modules/session/usecases/delete-session.ts"
import { listAgentCommands } from "../modules/session/usecases/list-agent-commands.ts"
import { listArchivedSessions } from "../modules/session/usecases/list-archived-sessions.ts"
import { restoreSession } from "../modules/session/usecases/restore-session.ts"
import { answerApproval } from "../modules/session/usecases/answer-approval.ts"
import { answerQuestion } from "../modules/session/usecases/answer-question.ts"
import { interruptSession } from "../modules/session/usecases/interrupt-session.ts"
import { sendNow } from "../modules/session/usecases/send-now.ts"
import { withdrawMessage } from "../modules/session/usecases/withdraw-message.ts"
import { createSession } from "../modules/session/usecases/create-session.ts"
import { listSessions } from "../modules/session/usecases/list-sessions.ts"
import { pickBranch } from "../modules/session/usecases/pick-branch.ts"
import { pickWorkingFolder } from "../modules/session/usecases/pick-working-folder.ts"
import { renameSession } from "../modules/session/usecases/rename-session.ts"
import { markSeen } from "../modules/session/usecases/mark-seen.ts"
import { fastForward } from "../modules/session/usecases/fast-forward.ts"
import { switchToDefaultBranch } from "../modules/session/usecases/switch-to-default-branch.ts"
import { setHarness } from "../modules/session/usecases/set-harness.ts"
import { setRunOptions } from "../modules/session/usecases/set-run-options.ts"
import { sendMessage } from "../modules/session/usecases/send-message.ts"
import { layerSessionFeed } from "../modules/session/usecases/session-feed.ts"
import { layerSessionRuns } from "../modules/session/usecases/session-runs.ts"
import { stopTask } from "../modules/session/usecases/stop-task.ts"
import { taskOutput } from "../modules/session/usecases/task-output.ts"
import { watchSessions } from "../modules/session/usecases/watch-sessions.ts"
import { layerWorktreeCleanup } from "../modules/session/usecases/worktree-cleanup.ts"
import { layerPluginSettingDeclarations } from "./plugin-setting-declarations.ts"
import { layerPluginProjects } from "./plugin-projects.ts"
import { layerCurrentSettings } from "../modules/setting/usecases/current-settings.ts"
import { getSetting } from "../modules/setting/usecases/get-setting.ts"
import { setSetting } from "../modules/setting/usecases/set-setting.ts"
import { watchSettings } from "../modules/setting/usecases/watch-settings.ts"
import { layerSqliteTabStore } from "../modules/tab/adapters/sqlite-tab-store.ts"
import { layerTabPushes, TabPushes } from "../modules/tab/usecases/tab-pushes.ts"
import { layerImageCompression } from "../modules/tab/usecases/image-compression.ts"
import { layerProjectTabs } from "../modules/tab/usecases/project-tabs.ts"
import { layerSessionTabs } from "../modules/tab/usecases/session-tabs.ts"
import { layerSessionsWithTab } from "../modules/tab/usecases/sessions-with-tab.ts"
import { closeSubView } from "../modules/tab/usecases/close-sub-view.ts"
import { closeTab } from "../modules/tab/usecases/close-tab.ts"
import { listSubViews } from "../modules/tab/usecases/list-sub-views.ts"
import { listTabs } from "../modules/tab/usecases/list-tabs.ts"
import { openSubView } from "../modules/tab/usecases/open-sub-view.ts"
import { openTab } from "../modules/tab/usecases/open-tab.ts"
import { openPage } from "../modules/tab/usecases/open-page.ts"
import { closePage } from "../modules/tab/usecases/close-page.ts"
import { reorderTabs } from "../modules/tab/usecases/reorder-tabs.ts"
import { reorderSubViews } from "../modules/tab/usecases/reorder-sub-views.ts"
import { selectSessionTab } from "../modules/tab/usecases/select-session-tab.ts"
import { setFullWidth } from "../modules/tab/usecases/set-full-width.ts"
import { layerSqliteTranscriptStore } from "../modules/transcript/adapters/sqlite-transcript-store.ts"
import { layerFsImageStore } from "../modules/transcript/adapters/fs-image-store.ts"
import { layerFsAttachedFileStore } from "../modules/transcript/adapters/fs-attached-file-store.ts"
import { attachFile } from "../modules/transcript/usecases/attach-file.ts"
import { getItems } from "../modules/transcript/usecases/get-items.ts"
import { getItemPosition } from "../modules/transcript/usecases/get-item-position.ts"
import { getTaskItems } from "../modules/transcript/usecases/get-task-items.ts"
import { getToolCall } from "../modules/transcript/usecases/get-tool-call.ts"
import { deleteImages } from "../modules/transcript/usecases/delete-images.ts"
import { getImageSpace } from "../modules/transcript/usecases/get-image-space.ts"
import { listImages } from "../modules/transcript/usecases/list-images.ts"
import { listUserMessages } from "../modules/transcript/usecases/list-user-messages.ts"
import { listSentMessages } from "../modules/transcript/usecases/list-sent-messages.ts"
import { layerItemFeed } from "../modules/transcript/usecases/item-feed.ts"
import { watchItems } from "../modules/transcript/usecases/watch-items.ts"
import { watchUsage } from "../modules/transcript/usecases/watch-usage.ts"
import { layerNodePty } from "../modules/terminal/adapters/node-pty.ts"
import { closeTerminal } from "../modules/terminal/usecases/close-terminal.ts"
import { openTerminal } from "../modules/terminal/usecases/open-terminal.ts"
import { renameTerminal } from "../modules/terminal/usecases/rename-terminal.ts"
import { resizeTerminal } from "../modules/terminal/usecases/resize-terminal.ts"
import { restartTerminal } from "../modules/terminal/usecases/restart-terminal.ts"
import { layerTerminalPorts } from "../modules/terminal/usecases/terminal-ports.ts"
import { terminalOutput } from "../modules/terminal/usecases/terminal-output.ts"
import { watchTerminals } from "../modules/terminal/usecases/watch-terminals.ts"
import { writeTerminal } from "../modules/terminal/usecases/write-terminal.ts"
import { layerChildProcessLauncher } from "../modules/language-server/adapters/child-process-launcher.ts"
import { layerFsTsgoFinder } from "../modules/language-server/adapters/fs-tsgo-finder.ts"
import {
  layerLanguageServers,
  LanguageServers,
} from "../modules/language-server/usecases/language-servers.ts"
import { layerLanguageServerFiles } from "./language-server-files.ts"
import { layerSqliteMiniAppTrust } from "../modules/mini-app/adapters/sqlite-mini-app-trust.ts"
import { layerMiniAppsWithSessionPort, MiniApps } from "../modules/mini-app/usecases/mini-apps.ts"
import { MiniAppChannels } from "../modules/mini-app/usecases/mini-app-channels.ts"
import { layerGitCli } from "../modules/worktree/adapters/git-cli.ts"
import { layerFirstMessageReading } from "../modules/session/usecases/first-message-reading.ts"
import { layerOriginFetch } from "../modules/worktree/usecases/origin-fetch.ts"
import { layerUnrestoredSubViewsDropped } from "../modules/tab/usecases/drop-unrestored-sub-views.ts"
import { checkoutStatus } from "../modules/worktree/usecases/checkout-status.ts"
import { listBranches } from "../modules/worktree/usecases/list-branches.ts"
import { listWorktrees } from "../modules/worktree/usecases/list-worktrees.ts"
import { newWorktreeBase } from "../modules/worktree/usecases/new-worktree-base.ts"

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
        layerGitCli,
        layerNodePty,
        layerFsWorkingFolders,
        layerFsFolderReader,
        layerFsFolderWatcher,
        layerFsFileReader,
        layerSignedFileUrls,
        layerFsFileWriter,
        layerFsFileEntries,
        layerSqliteSessionStore,
        layerSqliteTabStore,
        layerSqliteTranscriptStore,
        layerFsImageStore,
        layerFsAttachedFileStore,
        layerItemFeed,
        layerSqliteAnnotationStore,
        layerAnnotationFeed,
        layerSqliteReviewCommentStore,
        layerReviewCommentFeed,
        layerPluginBridge,
        layerTabPushes,
        layerSqlitePluginStorage,
        layerSqliteProjectPluginTrust,
        layerSqliteMiniAppTrust,
      ),
    ),
    Layer.provideMerge(layerFsProjectTrust),
    Layer.provideMerge(layerSqliteProjectStore),
    Layer.provideMerge(layerSqliteOnboardingStore),
    Layer.provideMerge(layerFsProjectIconFiles),
  )

export const layerServices = layerServicesWith(layerSessionRuns)

type Handlers = Record<string, (...args: never[]) => unknown>

const logFailures = <H extends Handlers>(handlers: H): H =>
  Object.fromEntries(
    Object.entries(handlers).map(([action, handler]) => [
      action,
      (...args: never[]) => {
        const result = handler(...args)
        if (Stream.isStream(result))
          return result.pipe(Stream.tapCause((cause) => logFailure(action, cause)))
        if (Effect.isEffect(result))
          return result.pipe(Effect.tapCause((cause) => logFailure(action, cause)))
        return result
      },
    ]),
  ) as H

export const handlers = Rpcs.toLayer(
  logFailures(
    Rpcs.of({
      "server.getVersion": () => getVersion,
      "server.listHarnesses": () => listHarnesses,
      "server.getRunOptions": ({ harness }) => getRunOptions(harness),
      "server.getHomeFolder": () => getHomeFolder,
      "server.doctor": () => doctor,
      "onboarding.get": () => getOnboarding,
      "onboarding.finish": () => finishOnboarding,
      "annotation.add": ({ target, ns, kind, data }) => addAnnotation(target, ns, kind, data),
      "annotation.remove": ({ id }) => removeAnnotation(id),
      "annotation.list": ({ target, kind }) => listAnnotations(target, kind),
      "annotation.watch": ({ target }) => watchAnnotations(target),
      "reviewComment.add": addReviewComment,
      "reviewComment.update": ({ id, text }) => updateReviewComment(id, text),
      "reviewComment.remove": ({ id }) => removeReviewComment(id),
      "reviewComment.clear": ({ sessionId }) => clearReviewComments(sessionId),
      "reviewComment.list": ({ sessionId }) => listReviewComments(sessionId),
      "reviewComment.watch": ({ sessionId }) => watchReviewComments(sessionId),
      "cli.getShellInstall": () => getShellInstall,
      "cli.installInShell": () => installInShell,
      "keybinding.watch": () => watchKeybindings,
      "keybinding.edit": ({ edits }) => editKeybindings(edits),
      "log.writeError": (report) => writeError(report),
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
        Effect.flatMap(PluginBridge, (bridge) =>
          SubscriptionRef.set(bridge.windowVisible, visible),
        ),
      "plugin.reload": ({ id }) => reloadPlugin(id),
      "plugin.check": ({ id }) => checkPlugin(id),
      "plugin.create": ({ id }) => createPlugin(id),
      "setting.watch": () => watchSettings,
      "setting.get": ({ path }) => getSetting(path),
      "setting.set": ({ path, value }) => setSetting(path, value),
      // Which projects ship a project plugin follows the open projects.
      "project.open": ({ path, trust }) =>
        openProject(path, trust).pipe(
          Effect.tap(() => Effect.flatMap(ProjectPluginUpdates, (updates) => updates.publish)),
        ),
      "project.close": ({ path }) =>
        closeProject(path).pipe(
          Effect.tap(() => Effect.flatMap(ProjectPluginUpdates, (updates) => updates.publish)),
        ),
      "project.select": ({ path }) => selectProject(path),
      "project.list": () => listProjects,
      "project.setIcon": ({ path, change }) => setProjectIcon(path, change),
      "project.getIconImage": ({ path }) => getProjectIconImage(path),
      "project.getDefaults": ({ path }) => getProjectDefaults(path),
      "project.setDefaults": ({ path, defaults }) => setProjectDefaults(path, defaults),
      "tab.open": ({ sessionId, after }) => openTab(sessionId, after),
      "tab.close": ({ sessionId }) => closeTab(sessionId),
      "tab.reorder": ({ projectPath, keys }) => reorderTabs(projectPath, keys),
      "tab.openPage": ({ projectPath, page }) => openPage(projectPath, page),
      "tab.closePage": ({ projectPath, page }) => closePage(projectPath, page),
      "tab.list": ({ projectPath }) => listTabs(projectPath),
      "tab.watchPushed": () =>
        Stream.unwrap(
          Effect.map(TabPushes, (pushes) => pushes.changes.pipe(Stream.mapEffect(listTabs))),
        ),
      "tab.listSubViews": ({ sessionId }) => listSubViews(sessionId),
      "tab.openSubView": ({ sessionId, subView }) => openSubView(sessionId, subView),
      "tab.closeSubView": ({ sessionId, subView }) => closeSubView(sessionId, subView),
      "tab.reorderSubViews": ({ sessionId, keys }) => reorderSubViews(sessionId, keys),
      "tab.setFullWidth": ({ sessionId, fullWidth }) => setFullWidth(sessionId, fullWidth),
      "tab.selectSessionTab": ({ sessionId }) => selectSessionTab(sessionId),
      "session.create": ({ projectPath }) => createSession(projectPath),
      "session.setRunOptions": ({ sessionId, options }) => setRunOptions(sessionId, options),
      "session.setHarness": ({ sessionId, harness }) => setHarness(sessionId, harness),
      "session.list": ({ projectPath }) => listSessions(projectPath),
      "session.listArchived": ({ projectPath }) => listArchivedSessions(projectPath),
      "session.archive": ({ sessionId }) => archiveSession(sessionId),
      "session.restore": ({ sessionId }) => restoreSession(sessionId),
      "session.delete": ({ sessionId }) => deleteSession(sessionId),
      "session.rename": ({ sessionId, title, by }) => renameSession(sessionId, title, by),
      "session.markSeen": ({ sessionId, statusChangedAt }) => markSeen(sessionId, statusChangedAt),
      "session.sendMessage": ({ sessionId, messageId, text, images = [], workingFolder }) =>
        // A message the server accepted is sent even when the client stops waiting.
        Effect.uninterruptible(sendMessage(sessionId, messageId, text, images, workingFolder)),
      "session.pickWorkingFolder": ({ sessionId, workingFolder }) =>
        pickWorkingFolder(sessionId, workingFolder),
      "session.answerApproval": ({ sessionId, requestId, allow, choice }) =>
        answerApproval(sessionId, requestId, allow, choice),
      "session.answerQuestion": ({ sessionId, requestId, answers }) =>
        answerQuestion(sessionId, requestId, answers),
      "session.pickBranch": ({ sessionId, name, remote }) => pickBranch(sessionId, name, remote),
      "session.interrupt": ({ sessionId }) => interruptSession(sessionId),
      "session.stopTask": ({ sessionId, taskId }) => stopTask(sessionId, taskId),
      "session.taskOutput": ({ sessionId, taskId }) => taskOutput(sessionId, taskId),
      "session.listAgentCommands": ({ sessionId }) => listAgentCommands(sessionId),
      "session.sendNow": ({ sessionId }) => sendNow(sessionId),
      "session.withdrawMessage": ({ sessionId, messageId }) =>
        withdrawMessage(sessionId, messageId),
      "session.switchToDefaultBranch": ({ sessionId, localChanges }) =>
        switchToDefaultBranch(sessionId, localChanges),
      "session.fastForward": ({ sessionId, stash }) => fastForward(sessionId, stash),
      "session.watch": ({ projectPath }) => watchSessions(projectPath),
      "worktree.list": ({ projectPath }) => listWorktrees(projectPath),
      "worktree.newBase": ({ projectPath }) =>
        newWorktreeBase(projectPath).pipe(
          // Git fails outside a repository, where no worktree can start.
          Effect.orElseSucceed(() => null),
        ),
      "worktree.checkoutStatus": ({ projectPath }) =>
        checkoutStatus(projectPath).pipe(
          Effect.tapError((error) =>
            Effect.logWarning(`could not read the checkout of ${projectPath}`, error),
          ),
          // Git fails outside a repository, where there is nothing to switch or pull.
          Effect.orElseSucceed(() => null),
        ),
      "worktree.listBranches": ({ projectPath }) => listBranches(projectPath),
      "terminal.open": ({ sessionId, folder, cols, rows }) =>
        openTerminal(sessionId, cols, rows, folder),
      "terminal.restart": ({ terminalId, cols, rows }) => restartTerminal(terminalId, cols, rows),
      "terminal.write": ({ terminalId, data }) => writeTerminal(terminalId, data),
      "terminal.resize": ({ terminalId, cols, rows }) => resizeTerminal(terminalId, cols, rows),
      "terminal.rename": ({ terminalId, title }) => renameTerminal(terminalId, title),
      "terminal.close": ({ terminalId }) => closeTerminal(terminalId),
      "terminal.watch": ({ sessionId }) => watchTerminals(sessionId),
      "terminal.output": ({ terminalId }) => terminalOutput(terminalId),
      "languageServer.resolve": ({ sessionId, path }) =>
        Effect.flatMap(LanguageServers, (servers) => servers.resolve(sessionId, path)),
      "languageServer.messages": ({ serverId }) =>
        Stream.unwrap(Effect.map(LanguageServers, (servers) => servers.messages(serverId))),
      "languageServer.send": ({ serverId, data }) =>
        Effect.flatMap(LanguageServers, (servers) => servers.send(serverId, data)),
      "languageServer.show": ({ serverId, viewId, shown }) =>
        Effect.flatMap(LanguageServers, (servers) => servers.show(serverId, viewId, shown)),
      "miniApp.watch": ({ projectPath }) =>
        Stream.unwrap(Effect.map(MiniApps, (apps) => apps.watch(projectPath))),
      "miniApp.list": ({ folder }) => Effect.flatMap(MiniApps, (apps) => apps.list(folder)),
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
      "file.listFolder": ({ sessionId, path, folder }) => listFolder(sessionId, path, folder),
      "file.listOutsideFolder": ({ sessionId, path }) => listOutsideFolder(sessionId, path),
      "file.readFile": ({ sessionId, path, folder }) => readFile(sessionId, path, folder),
      "file.readOutsideFile": ({ sessionId, path }) => readOutsideFile(sessionId, path),
      "file.listBrowsableFolders": ({ sessionId }) => listBrowsableFolders(sessionId),
      "file.listFiles": ({ sessionId, folder, generation }) =>
        listFiles(sessionId, folder, generation),
      "file.exists": ({ sessionId, paths, folder }) => fileExists(sessionId, paths, folder),
      "file.gitStatus": ({ sessionId, folder }) => readGitStatus(sessionId, folder),
      "file.listChanges": ({ sessionId }) => listChanges(sessionId),
      "file.readDiff": ({ sessionId, path }) => readDiff(sessionId, path),
      "file.listCommittedChanges": ({ sessionId, base, bases }) =>
        listCommittedChanges(sessionId, base, bases),
      "file.listBaseBranches": ({ sessionId, repository }) =>
        listBaseBranches(sessionId, repository),
      "file.readCommittedDiff": ({ sessionId, path, base }) =>
        readCommittedDiff(sessionId, path, base),
      "file.discardChanges": ({ sessionId, paths }) => discardChanges(sessionId, paths),
      "file.watch": ({ sessionId, folder }) => watchFolder(sessionId, folder),
      "file.searchText": ({ sessionId, query, folder }) => searchText(sessionId, query, folder),
      "file.writeFile": ({ sessionId, path, text, expectedVersion, folder }) =>
        writeFile(sessionId, path, text, expectedVersion, folder),
      "file.createFile": ({ sessionId, path, folder }) => createFile(sessionId, path, folder),
      "file.createFolder": ({ sessionId, path, folder }) => createFolder(sessionId, path, folder),
      "file.moveEntry": ({ sessionId, from, to, folder }) => moveEntry(sessionId, from, to, folder),
      "file.copyEntry": ({ sessionId, from, to, folder }) => copyEntry(sessionId, from, to, folder),
      "transcript.getItems": ({ sessionId, position, before, after }) =>
        getItems(sessionId, position, before, after),
      "transcript.getItemPosition": ({ sessionId, itemId }) => getItemPosition(sessionId, itemId),
      "transcript.watchItems": ({ sessionId, before }) => watchItems(sessionId, before),
      "transcript.watchUsage": ({ sessionId }) => watchUsage(sessionId),
      "transcript.getTaskItems": ({ sessionId, toolCallId }) => getTaskItems(sessionId, toolCallId),
      "transcript.getToolCall": ({ sessionId, itemId }) => getToolCall(sessionId, itemId),
      "transcript.listImages": ({ sessionId }) => listImages(sessionId),
      "transcript.listUserMessages": ({ sessionId }) => listUserMessages(sessionId),
      "transcript.listSentMessages": ({ projectPath }) => listSentMessages(projectPath),
      "transcript.getImageSpace": (selection) => getImageSpace(selection),
      "transcript.deleteImages": (selection) => deleteImages(selection),
      "transcript.attachFile": ({ sessionId, path }) =>
        // Interrupted mid-copy, the session check after it would not run.
        Effect.uninterruptible(attachFile(sessionId, path)),
    }),
  ),
)
