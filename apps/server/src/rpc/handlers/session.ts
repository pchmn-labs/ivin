import { SessionRpcs } from "@ivin/contracts/session"
import { Effect, Layer } from "effect"
import { layerSqliteSessionStore } from "../../modules/session/adapters/sqlite-session-store.ts"
import { answerApproval } from "../../modules/session/usecases/answer-approval.ts"
import { answerQuestion } from "../../modules/session/usecases/answer-question.ts"
import { archiveSession } from "../../modules/session/usecases/archive-session.ts"
import { createBlankChild } from "../../modules/session/usecases/create-blank-child.ts"
import { createChildSession } from "../../modules/session/usecases/create-child-session.ts"
import { createSession } from "../../modules/session/usecases/create-session.ts"
import { deleteSession } from "../../modules/session/usecases/delete-session.ts"
import { showDrawing } from "../../modules/session/usecases/show-drawing.ts"
import { fastForward } from "../../modules/session/usecases/fast-forward.ts"
import { layerFirstMessageReading } from "../../modules/session/usecases/first-message-reading.ts"
import { inspectSession } from "../../modules/session/usecases/inspect-session.ts"
import { interruptSession } from "../../modules/session/usecases/interrupt-session.ts"
import { listAgentCommands } from "../../modules/session/usecases/list-agent-commands.ts"
import { readAccountUsage } from "../../modules/session/usecases/read-account-usage.ts"
import { listArchivedSessions } from "../../modules/session/usecases/list-archived-sessions.ts"
import { listSessions } from "../../modules/session/usecases/list-sessions.ts"
import { markSeen } from "../../modules/session/usecases/mark-seen.ts"
import { pickBranch } from "../../modules/session/usecases/pick-branch.ts"
import { pickWorkingFolder } from "../../modules/session/usecases/pick-working-folder.ts"
import { renameSession } from "../../modules/session/usecases/rename-session.ts"
import { restoreSession } from "../../modules/session/usecases/restore-session.ts"
import { sendMessage } from "../../modules/session/usecases/send-message.ts"
import { sendNow } from "../../modules/session/usecases/send-now.ts"
import { layerSessionFeed } from "../../modules/session/usecases/session-feed.ts"
import { SessionFileLists } from "../../modules/session/usecases/session-file-lists.ts"
import { layerSessionRuns } from "../../modules/session/usecases/session-runs.ts"
import { layerSessionMessageGrants } from "../../modules/session/usecases/session-message-grants.ts"
import { listOtherSessions } from "../../modules/session/usecases/list-other-sessions.ts"
import { readMessages } from "../../modules/session/usecases/read-messages.ts"
import { sendToSession } from "../../modules/session/usecases/send-to-session.ts"
import { SessionTabs } from "../../modules/session/usecases/session-tabs.ts"
import { SessionLanguageServers } from "../../modules/session/usecases/session-language-servers.ts"
import { SessionTerminals } from "../../modules/session/usecases/session-terminals.ts"
import { setHarness } from "../../modules/session/usecases/set-harness.ts"
import { setRunOptions } from "../../modules/session/usecases/set-run-options.ts"
import { closeTodoList } from "../../modules/session/usecases/close-todo-list.ts"
import { stopTask } from "../../modules/session/usecases/stop-task.ts"
import { switchToDefaultBranch } from "../../modules/session/usecases/switch-to-default-branch.ts"
import { taskOutput } from "../../modules/session/usecases/task-output.ts"
import { watchSessions } from "../../modules/session/usecases/watch-sessions.ts"
import { withdrawMessage } from "../../modules/session/usecases/withdraw-message.ts"
import { layerWorktreeCleanup } from "../../modules/session/usecases/worktree-cleanup.ts"
import { OpenTerminals } from "../../modules/worktree/usecases/open-terminals.ts"
import { layerPluginSessionProject } from "../plugin-session-project.ts"
import { layerAnnotationServices } from "./annotation.ts"
import { logFailures } from "./log-failures.ts"
import { layerPluginDomainServices } from "./plugin.ts"
import { layerProjectNoopPorts, layerProjectServices } from "./project.ts"
import { layerReviewCommentServices } from "./review-comment.ts"
import { layerSettingServices } from "./setting.ts"
import { layerTranscriptNoopPorts, layerTranscriptServices } from "./transcript.ts"
import { layerWorktreeServices } from "./worktree.ts"

export const layerSessionAdapters = layerSqliteSessionStore

export const layerSessionOnlyNoopPorts = Layer.mergeAll(
  Layer.succeed(SessionLanguageServers)({ release: () => Effect.void }),
  Layer.succeed(SessionTabs)({
    remove: () => Effect.void,
    openAfterParent: () => Effect.void,
    openSessionIds: () => Effect.succeed([]),
  }),
  Layer.succeed(SessionTerminals)({
    closeAll: () => Effect.void,
    closeOutside: () => Effect.void,
  }),
  Layer.succeed(OpenTerminals)({ isOpenIn: () => Effect.succeed(false) }),
  Layer.succeed(SessionFileLists)({ forget: () => Effect.void }),
)

export const layerSessionNoopPorts = Layer.mergeAll(
  layerSessionOnlyNoopPorts,
  layerProjectNoopPorts,
  layerTranscriptNoopPorts,
)

// Session services and their level 1-6 dependencies; upward ports stay open for higher slices.
export const layerSessionCore = (sessionRuns: typeof layerSessionRuns = layerSessionRuns) =>
  layerFirstMessageReading.pipe(
    Layer.provideMerge(layerWorktreeCleanup),
    Layer.provideMerge(sessionRuns),
    Layer.provideMerge(layerSessionMessageGrants),
    Layer.provideMerge(layerSettingServices),
    Layer.provideMerge(layerSessionFeed),
    Layer.provideMerge(layerPluginSessionProject),
    Layer.provideMerge(layerWorktreeServices),
    Layer.provideMerge(
      Layer.mergeAll(
        layerSessionAdapters,
        layerTranscriptServices,
        layerAnnotationServices,
        layerReviewCommentServices,
        layerPluginDomainServices,
      ),
    ),
    Layer.provideMerge(layerProjectServices),
  )

export const layerSessionServicesWith = (sessionRuns: typeof layerSessionRuns = layerSessionRuns) =>
  layerSessionCore(sessionRuns).pipe(Layer.provideMerge(layerSessionNoopPorts))

export const layerSessionServices = layerSessionServicesWith()

export const sessionHandlers = SessionRpcs.toLayer(
  logFailures(
    SessionRpcs.of({
      "session.create": ({ projectPath, parentSessionId }) =>
        parentSessionId === undefined
          ? createSession(projectPath)
          : createBlankChild(projectPath, parentSessionId),
      "session.createChild": createChildSession,
      "session.setRunOptions": ({ sessionId, options }) => setRunOptions(sessionId, options),
      "session.setHarness": ({ sessionId, harness }) => setHarness(sessionId, harness),
      "session.list": ({ projectPath }) => listSessions(projectPath),
      "session.listArchived": ({ projectPath }) => listArchivedSessions(projectPath),
      "session.archive": ({ sessionId }) => archiveSession(sessionId),
      "session.restore": ({ sessionId }) => restoreSession(sessionId),
      "session.delete": ({ sessionId }) => deleteSession(sessionId),
      "session.inspect": ({ sessionId, read, type }) => inspectSession(sessionId, read, type),
      "session.listOthers": ({ sessionId }) => listOtherSessions(sessionId),
      "session.readMessages": ({ sessionId, fromSessionId, limit }) =>
        readMessages(sessionId, fromSessionId, limit),
      "session.sendToSession": ({ sessionId, fromSessionId, text }) =>
        sendToSession(sessionId, fromSessionId, text),
      "session.showDrawing": ({ sessionId, title, html, show }) =>
        showDrawing(sessionId, title, html, show),
      "session.rename": ({ sessionId, title, by }) => renameSession(sessionId, title, by),
      "session.markSeen": ({ sessionId, statusChangedAt }) => markSeen(sessionId, statusChangedAt),
      "session.sendMessage": ({
        sessionId,
        messageId,
        text,
        images = [],
        workingFolder,
        tellParent,
      }) =>
        // A message the server accepted is sent even when the client stops waiting.
        Effect.uninterruptible(
          sendMessage(sessionId, messageId, text, images, workingFolder, {}, tellParent),
        ),
      "session.pickWorkingFolder": ({ sessionId, workingFolder }) =>
        pickWorkingFolder(sessionId, workingFolder),
      "session.answerApproval": ({ sessionId, requestId, allow, choice }) =>
        answerApproval(sessionId, requestId, allow, choice),
      "session.answerQuestion": ({ sessionId, requestId, answers }) =>
        answerQuestion(sessionId, requestId, answers),
      "session.pickBranch": ({ sessionId, name, remote }) => pickBranch(sessionId, name, remote),
      "session.interrupt": ({ sessionId, turn }) => interruptSession(sessionId, turn),
      "session.closeTodoList": ({ sessionId, toolCallId }) => closeTodoList(sessionId, toolCallId),
      "session.stopTask": ({ sessionId, taskId }) => stopTask(sessionId, taskId),
      "session.taskOutput": ({ sessionId, taskId }) => taskOutput(sessionId, taskId),
      "session.listAgentCommands": ({ sessionId }) => listAgentCommands(sessionId),
      "session.readAccountUsage": ({ sessionId }) => readAccountUsage(sessionId),
      "session.sendNow": ({ sessionId }) => sendNow(sessionId),
      "session.withdrawMessage": ({ sessionId, messageId }) =>
        withdrawMessage(sessionId, messageId),
      "session.switchToDefaultBranch": ({ sessionId, localChanges }) =>
        switchToDefaultBranch(sessionId, localChanges),
      "session.fastForward": ({ sessionId, stash }) => fastForward(sessionId, stash),
      "session.watch": ({ projectPath }) => watchSessions(projectPath),
    }),
  ),
)
