import { SessionRpcs } from "@ivin/contracts/session"
import { Effect } from "effect"
import { layerSqliteSessionStore } from "../../modules/session/adapters/sqlite-session-store.ts"
import { answerApproval } from "../../modules/session/usecases/answer-approval.ts"
import { answerQuestion } from "../../modules/session/usecases/answer-question.ts"
import { archiveSession } from "../../modules/session/usecases/archive-session.ts"
import { createSession } from "../../modules/session/usecases/create-session.ts"
import { deleteSession } from "../../modules/session/usecases/delete-session.ts"
import { fastForward } from "../../modules/session/usecases/fast-forward.ts"
import { interruptSession } from "../../modules/session/usecases/interrupt-session.ts"
import { listAgentCommands } from "../../modules/session/usecases/list-agent-commands.ts"
import { listArchivedSessions } from "../../modules/session/usecases/list-archived-sessions.ts"
import { listSessions } from "../../modules/session/usecases/list-sessions.ts"
import { markSeen } from "../../modules/session/usecases/mark-seen.ts"
import { pickBranch } from "../../modules/session/usecases/pick-branch.ts"
import { pickWorkingFolder } from "../../modules/session/usecases/pick-working-folder.ts"
import { renameSession } from "../../modules/session/usecases/rename-session.ts"
import { restoreSession } from "../../modules/session/usecases/restore-session.ts"
import { sendMessage } from "../../modules/session/usecases/send-message.ts"
import { sendNow } from "../../modules/session/usecases/send-now.ts"
import { setHarness } from "../../modules/session/usecases/set-harness.ts"
import { setRunOptions } from "../../modules/session/usecases/set-run-options.ts"
import { stopTask } from "../../modules/session/usecases/stop-task.ts"
import { switchToDefaultBranch } from "../../modules/session/usecases/switch-to-default-branch.ts"
import { taskOutput } from "../../modules/session/usecases/task-output.ts"
import { watchSessions } from "../../modules/session/usecases/watch-sessions.ts"
import { withdrawMessage } from "../../modules/session/usecases/withdraw-message.ts"

export const layerSessionAdapters = layerSqliteSessionStore

export const sessionHandlers = SessionRpcs.of({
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
  "session.withdrawMessage": ({ sessionId, messageId }) => withdrawMessage(sessionId, messageId),
  "session.switchToDefaultBranch": ({ sessionId, localChanges }) =>
    switchToDefaultBranch(sessionId, localChanges),
  "session.fastForward": ({ sessionId, stash }) => fastForward(sessionId, stash),
  "session.watch": ({ projectPath }) => watchSessions(projectPath),
})
