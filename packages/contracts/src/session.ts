import { Effect, Schema } from "effect"
import { Rpc, RpcGroup } from "effect/rpc"
import {
  ImageData,
  ImageRef,
  MessageItem,
  QuestionAnswer,
  RunOption,
  SentBy,
  TaskKind,
  TranscriptEvent,
  TranscriptItem,
} from "./transcript.ts"
import { DrawingRefused, ShownDrawing } from "./drawing.ts"
import { Harness } from "./harness.ts"
import { ProjectNotTrusted } from "./project.ts"

// `waiting`: the agent waits on the user, such as an approval or an answer to its questions.
// `in_background`: no turn runs, but a subagent or a command the agent started still does.
export const SessionStatus = Schema.Literals([
  "preparing_worktree",
  "working",
  "waiting",
  "in_background",
  "idle",
  "failed",
])
export type SessionStatus = typeof SessionStatus.Type

// What a `waiting` session waits on; null in every other status.
export const WaitingFor = Schema.NullOr(Schema.Literals(["approval", "question"]))
export type WaitingFor = typeof WaitingFor.Type

// A task the agent runs in the background, as the session lists it while it runs.
export const BackgroundTask = Schema.Struct({
  taskId: Schema.String,
  kind: TaskKind,
  description: Schema.String,
  itemId: Schema.String,
  toolCallId: Schema.String,
  // Epoch milliseconds of its start.
  at: Schema.Number,
})
export type BackgroundTask = typeof BackgroundTask.Type

export { Harness } from "./harness.ts"

// What the user can send as `/name` at the start of a message; the harness runs it.
export const AgentCommand = Schema.Struct({
  name: Schema.String,
  description: Schema.String,
  argumentHint: Schema.NullOr(Schema.String),
  kind: Schema.Literals(["skill", "command"]),
  // Where a skill comes from; null for the harness's own commands.
  source: Schema.NullOr(Schema.Literals(["project", "user", "plugin", "built-in"])),
})
export type AgentCommand = typeof AgentCommand.Type

export const RunOptions = Schema.Struct({
  model: Schema.String,
  effort: Schema.String,
  permissionMode: Schema.String,
})
export type RunOptions = typeof RunOptions.Type

// `value` is what the harness takes; `name` is what the user reads.
export const OfferedValue = Schema.Struct({
  value: Schema.String,
  name: Schema.String,
  description: Schema.NullOr(Schema.String),
})
export type OfferedValue = typeof OfferedValue.Type

export const OfferedModel = Schema.Struct({
  ...OfferedValue.fields,
  // The effort values this model accepts; empty when it takes no effort.
  efforts: Schema.Array(Schema.String),
  // A pinned earlier version, listed after the latest models.
  older: Schema.Boolean,
  // The heading it is listed under, such as the provider it runs through.
  group: Schema.optionalKey(Schema.String),
})
export type OfferedModel = typeof OfferedModel.Type

// What a harness offers for each run option, from its provider.
export const HarnessRunOptions = Schema.Struct({
  model: Schema.Struct({ values: Schema.Array(OfferedModel), default: Schema.String }),
  effort: Schema.Struct({ values: Schema.Array(OfferedValue), default: Schema.String }),
  permissionMode: Schema.Struct({ values: Schema.Array(OfferedValue), default: Schema.String }),
})
export type HarnessRunOptions = typeof HarnessRunOptions.Type

// `message`: the text the failed turn was sent with, for the composer to put back.
// `error`: what the agent reported, null when it reported nothing.
export const RelaunchFailure = Schema.Struct({
  previous: RunOptions,
  message: Schema.String,
  error: Schema.NullOr(Schema.String).pipe(Schema.withDecodingDefaultKey(Effect.succeed(null))),
})
export type RelaunchFailure = typeof RelaunchFailure.Type

export const PendingMessage = Schema.Struct({
  id: Schema.String,
  text: Schema.String,
  images: Schema.Array(ImageRef),
  ...SentBy,
})
export type PendingMessage = typeof PendingMessage.Type

export class SessionNotFound extends Schema.TaggedError<SessionNotFound>()("SessionNotFound", {
  sessionId: Schema.String,
}) {}

// What an agent cannot read or send a message to: a session of another project, an archived one, or its own.
export class SessionOutOfReach extends Schema.TaggedError<SessionOutOfReach>()(
  "SessionOutOfReach",
  { sessionId: Schema.String, reason: Schema.Literals(["otherProject", "archived", "itself"]) },
) {}

export class SessionMessageDenied extends Schema.TaggedError<SessionMessageDenied>()(
  "SessionMessageDenied",
  { sessionId: Schema.String },
) {}

export class SessionCreationDenied extends Schema.TaggedError<SessionCreationDenied>()(
  "SessionCreationDenied",
  { parentSessionId: Schema.String },
) {}

export class RunOptionNotOffered extends Schema.TaggedError<RunOptionNotOffered>()(
  "RunOptionNotOffered",
  { option: RunOption, value: Schema.String },
) {}

export class MessageNotWithdrawn extends Schema.TaggedError<MessageNotWithdrawn>()(
  "MessageNotWithdrawn",
  { sessionId: Schema.String, messageId: Schema.String },
) {}

export const RenamedBy = Schema.Literals(["user", "agent"])
export type RenamedBy = typeof RenamedBy.Type

export class SessionTitleChosenByUser extends Schema.TaggedError<SessionTitleChosenByUser>()(
  "SessionTitleChosenByUser",
  { sessionId: Schema.String },
) {}

export class ApprovalNotOpen extends Schema.TaggedError<ApprovalNotOpen>()("ApprovalNotOpen", {
  sessionId: Schema.String,
  requestId: Schema.String,
}) {}

export class QuestionNotOpen extends Schema.TaggedError<QuestionNotOpen>()("QuestionNotOpen", {
  sessionId: Schema.String,
  requestId: Schema.String,
}) {}

export class WorkingFolderDeleted extends Schema.TaggedError<WorkingFolderDeleted>()(
  "WorkingFolderDeleted",
  { sessionId: Schema.String },
) {}

export const WorkingFolderChoice = Schema.Union([
  // `path`: one of a workspace's project folders. Without it, a workspace's first message makes
  // new worktrees, and a pick goes to the first project folder.
  Schema.Struct({ kind: Schema.Literal("checkout"), path: Schema.optionalKey(Schema.String) }),
  // `folder`: on a workspace, a worktree of that project folder alone, instead of new worktrees.
  Schema.Struct({
    kind: Schema.Literal("new_worktree"),
    folder: Schema.optionalKey(Schema.String),
    // The session whose last commit it starts from, instead of origin's default branch.
    fromSessionId: Schema.optionalKey(Schema.String),
  }),
  Schema.Struct({ kind: Schema.Literal("existing_worktree"), path: Schema.String }),
])
export type WorkingFolderChoice = typeof WorkingFolderChoice.Type

// `not_a_worktree`: the chosen folder is no longer one of the project's worktrees.
// `not_a_project_folder`: the chosen folder is no longer one of the workspace's project folders.
export const WorktreeFailure = Schema.Literals([
  "git",
  "fetch_timed_out",
  "no_default_branch",
  "not_a_worktree",
  "not_a_project_folder",
])
export type WorktreeFailure = typeof WorktreeFailure.Type

// With `reason: "git"`, `gitMessage` is git's output, which the session's transcript shows too.
export class WorktreeNotCreated extends Schema.TaggedError<WorktreeNotCreated>()(
  "WorktreeNotCreated",
  {
    sessionId: Schema.String,
    reason: WorktreeFailure,
    folder: Schema.optional(Schema.String),
    gitMessage: Schema.optional(Schema.String),
  },
) {}

// Switching and fast-forwarding move the checkout under the agent, so only before the first message.
export class SessionAlreadyStarted extends Schema.TaggedError<SessionAlreadyStarted>()(
  "SessionAlreadyStarted",
  { sessionId: Schema.String },
) {}

// Another session's agent works in the checkout, which must not move under it.
export class CheckoutInUse extends Schema.TaggedError<CheckoutInUse>()("CheckoutInUse", {
  sessionId: Schema.String,
  blockingTitle: Schema.String,
}) {}

export class CheckoutHasLocalChanges extends Schema.TaggedError<CheckoutHasLocalChanges>()(
  "CheckoutHasLocalChanges",
  { sessionId: Schema.String },
) {}

// `message` is git's own output, which the user fixes the repository from.
export class GitRefused extends Schema.TaggedError<GitRefused>()("GitRefused", {
  sessionId: Schema.String,
  message: Schema.String,
  blockedByLocalChanges: Schema.Boolean,
  // The stash that still holds the user's changes after the step failed.
  stash: Schema.optional(Schema.String),
}) {}

export const LocalChangesChoice = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("stash") }),
  Schema.Struct({ kind: Schema.Literal("commit"), message: Schema.String }),
])
export type LocalChangesChoice = typeof LocalChangesChoice.Type

// A branch can only be picked while the agent is not running a turn.
export class SessionWorking extends Schema.TaggedError<SessionWorking>()("SessionWorking", {
  sessionId: Schema.String,
}) {}

export class CheckoutRefused extends Schema.TaggedError<CheckoutRefused>()("CheckoutRefused", {
  sessionId: Schema.String,
  // Git's own output, shown to the user, who fixes the repository from it.
  gitMessage: Schema.String,
}) {}

// `program`: the command the server looks for on the PATH; null when this server runs no such harness.
export class HarnessNotInstalled extends Schema.TaggedError<HarnessNotInstalled>()(
  "HarnessNotInstalled",
  { sessionId: Schema.String, harness: Harness, program: Schema.NullOr(Schema.String) },
) {}

export class AgentCommandsNotListed extends Schema.TaggedError<AgentCommandsNotListed>()(
  "AgentCommandsNotListed",
  { sessionId: Schema.String },
) {}

// `timeout`: the agent's process gave no answer in time.
export class AccountUsageNotRead extends Schema.TaggedError<AccountUsageNotRead>()(
  "AccountUsageNotRead",
  { sessionId: Schema.String, reason: Schema.Literals(["timeout", "failed"]) },
) {}

export const SendMessageError = Schema.Union([
  SessionNotFound,
  WorktreeNotCreated,
  WorkingFolderDeleted,
  ProjectNotTrusted,
  HarnessNotInstalled,
])
export type SendMessageError = typeof SendMessageError.Type

// `message`: the text that was not sent, for the composer to put back.
// `error`: as `session.sendMessage` fails with it, encoded; null for an unexpected failure.
export const FirstMessageFailure = Schema.Struct({
  message: Schema.String,
  error: Schema.NullOr(Schema.toEncoded(SendMessageError)),
})
export type FirstMessageFailure = typeof FirstMessageFailure.Type

// `parent_commit`: the last commit of the parent session's working folder.
export const ChildWorkingFolder = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("parent") }),
  Schema.Struct({
    kind: Schema.Literal("new_worktree"),
    from: Schema.Literals(["default_branch", "parent_commit"]),
  }),
])
export type ChildWorkingFolder = typeof ChildWorkingFolder.Type

export const Session = Schema.Struct({
  id: Schema.String,
  // The session it was created from, which may be archived or deleted since.
  parentSessionId: Schema.NullOr(Schema.String),
  projectPath: Schema.String,
  workingFolder: Schema.String,
  inWorktree: Schema.Boolean,
  // Null outside a git repository and on a detached HEAD.
  branch: Schema.NullOr(Schema.String),
  // The first user message is stored.
  started: Schema.Boolean,
  workingFolderDeleted: Schema.Boolean,
  title: Schema.String,
  harness: Harness,
  // The harness's own id for the conversation; null before the agent first starts.
  providerSessionId: Schema.NullOr(Schema.String),
  model: Schema.String,
  effort: Schema.String,
  permissionMode: Schema.String,
  relaunchFailure: Schema.NullOr(RelaunchFailure),
  firstMessageFailure: Schema.NullOr(FirstMessageFailure),
  pendingMessages: Schema.Array(PendingMessage),
  unreadMessages: Schema.Array(PendingMessage),
  promptSuggestion: Schema.NullOr(Schema.String),
  status: SessionStatus,
  waitingFor: WaitingFor,
  // In the order they started; empty once the agent stops.
  backgroundTasks: Schema.Array(BackgroundTask),
  statusChangedAt: Schema.DateTimeUtcFromMillis,
  unseen: Schema.Boolean,
  createdAt: Schema.DateTimeUtcFromMillis,
  lastActivityAt: Schema.DateTimeUtcFromMillis,
  archivedAt: Schema.NullOr(Schema.DateTimeUtcFromMillis),
  // 0 before the first image; the next pasted image takes the number after it.
  lastImageNumber: Schema.Int,
  // The turns the agent has started, 0 before the first; a Stop names the one it saw.
  turn: Schema.Int,
  // False once that turn has ended, even while a background task's request makes the session `waiting`.
  turnRunning: Schema.Boolean,
})
export type Session = typeof Session.Type

// A first message is stored even when the agent failed to start, so `started` alone does not say
// that an agent read one.
export const awaitsFirstAgent = ({
  started,
  status,
  providerSessionId,
}: Pick<Session, "started" | "status" | "providerSessionId">) =>
  !started || (status === "failed" && providerSessionId === null)

export const SessionInspection = Schema.Struct({
  session: Session,
  // What the harness exchanged with the agent, one message per line; null when nothing was recorded.
  recording: Schema.NullOr(Schema.String),
  // The files and folders the agent itself keeps for the conversation.
  providerFiles: Schema.Array(Schema.String),
  events: Schema.NullOr(Schema.Array(TranscriptEvent)),
  items: Schema.NullOr(Schema.Array(TranscriptItem)),
})
export type SessionInspection = typeof SessionInspection.Type

// `removed`: the session was archived or deleted.
export const SessionChange = Schema.Union([
  Schema.TaggedStruct("changed", { session: Session }),
  Schema.TaggedStruct("removed", { sessionId: Schema.String, projectPath: Schema.String }),
])
export type SessionChange = typeof SessionChange.Type

export const SessionRpcs = RpcGroup.make(
  // With `parentSessionId`, a child session, whose tab opens beside its parent's, not selected.
  Rpc.make("session.create", {
    payload: { projectPath: Schema.String, parentSessionId: Schema.optional(Schema.String) },
    success: Session,
    error: Schema.Union([SessionNotFound, SessionOutOfReach]),
  }),
  Rpc.make("session.list", {
    payload: { projectPath: Schema.String },
    success: Schema.Array(Session),
  }),
  // Most recently archived first.
  Rpc.make("session.listArchived", {
    payload: { projectPath: Schema.String },
    success: Schema.Array(Session),
  }),
  // Stops the agent and closes the session's tab.
  Rpc.make("session.archive", {
    payload: { sessionId: Schema.String },
    error: SessionNotFound,
  }),
  // The session comes back with no tab.
  Rpc.make("session.restore", {
    payload: { sessionId: Schema.String },
    success: Session,
    error: SessionNotFound,
  }),
  // Stops the agent, closes the session's tab and erases the session with its transcript.
  Rpc.make("session.delete", {
    payload: { sessionId: Schema.String },
    error: SessionNotFound,
  }),
  // `statusChangedAt` is the session's as the client saw it unseen.
  Rpc.make("session.markSeen", {
    payload: { sessionId: Schema.String, statusChangedAt: Schema.DateTimeUtcFromMillis },
    error: SessionNotFound,
  }),
  Rpc.make("session.rename", {
    payload: {
      sessionId: Schema.String,
      title: Schema.String,
      by: Schema.optional(RenamedBy),
    },
    success: Session,
    error: Schema.Union([SessionNotFound, SessionTitleChosenByUser]),
  }),
  // Checks the drawing an agent wrote and takes its picture; `show` adds it to the transcript, in place of the one
  // with the same title in the running turn.
  Rpc.make("session.showDrawing", {
    payload: {
      sessionId: Schema.String,
      title: Schema.String,
      html: Schema.String,
      show: Schema.Boolean,
    },
    success: ShownDrawing,
    error: Schema.Union([SessionNotFound, DrawingRefused]),
  }),
  // For an agent debugging a past session; `read` adds its events or items, of `type` alone when given.
  Rpc.make("session.inspect", {
    payload: {
      sessionId: Schema.String,
      read: Schema.optional(Schema.Literals(["events", "items"])),
      type: Schema.optional(Schema.String),
    },
    success: SessionInspection,
    error: SessionNotFound,
  }),
  // The sessions an agent reaches: its project's, archived ones and its own left out.
  Rpc.make("session.listOthers", {
    payload: { sessionId: Schema.String },
    success: Schema.Array(Session),
    error: SessionNotFound,
  }),
  // The last `limit` user and assistant messages; `fromSessionId` is the reading agent's session.
  Rpc.make("session.readMessages", {
    payload: {
      sessionId: Schema.String,
      fromSessionId: Schema.optional(Schema.String),
      limit: Schema.Int,
    },
    success: Schema.Array(MessageItem),
    error: Schema.Union([SessionNotFound, SessionOutOfReach]),
  }),
  // From an agent when `fromSessionId` is given, which may wait for the user's approval in that
  // session; from the user's own shell otherwise.
  Rpc.make("session.sendToSession", {
    payload: {
      sessionId: Schema.String,
      fromSessionId: Schema.optional(Schema.String),
      text: Schema.String,
    },
    success: Session,
    error: Schema.Union([SendMessageError, SessionOutOfReach, SessionMessageDenied]),
  }),
  // Asks for the user's approval in the parent session while its agent works, unless the settings
  // allow it; a run option left out is a new session's.
  Rpc.make("session.createChild", {
    payload: {
      parentSessionId: Schema.String,
      text: Schema.String,
      harness: Schema.optional(Harness),
      model: Schema.optional(Schema.String),
      effort: Schema.optional(Schema.String),
      permissionMode: Schema.optional(Schema.String),
      workingFolder: Schema.optional(ChildWorkingFolder),
    },
    success: Session,
    error: Schema.Union([
      SendMessageError,
      SessionOutOfReach,
      RunOptionNotOffered,
      SessionCreationDenied,
    ]),
  }),
  // The renderer picks `messageId`, so its optimistic message and the stored event share an id.
  // `workingFolder` is read on the first message only; the checkout when absent.
  // `tellParent` is read until an agent has started: a child session's is then asked to tell its
  // parent when it is done.
  Rpc.make("session.sendMessage", {
    payload: {
      sessionId: Schema.String,
      messageId: Schema.String,
      text: Schema.String,
      images: Schema.optional(Schema.Array(ImageData)),
      workingFolder: Schema.optional(WorkingFolderChoice),
      tellParent: Schema.optional(Schema.Boolean),
    },
    success: Session,
    error: SendMessageError,
  }),
  // Before the first message only; the run options become the new harness's defaults.
  Rpc.make("session.setHarness", {
    payload: { sessionId: Schema.String, harness: Harness },
    success: Session,
    error: Schema.Union([SessionNotFound, SessionAlreadyStarted, HarnessNotInstalled]),
  }),
  Rpc.make("session.setRunOptions", {
    payload: {
      sessionId: Schema.String,
      options: Schema.Struct({
        model: Schema.optionalKey(Schema.String),
        effort: Schema.optionalKey(Schema.String),
        permissionMode: Schema.optionalKey(Schema.String),
      }),
    },
    success: Session,
    error: Schema.Union([SessionNotFound, RunOptionNotOffered, HarnessNotInstalled]),
  }),
  Rpc.make("session.pickWorkingFolder", {
    payload: { sessionId: Schema.String, workingFolder: WorkingFolderChoice },
    success: Session,
    error: Schema.Union([SessionNotFound, SessionWorking, WorktreeNotCreated]),
  }),
  Rpc.make("session.answerApproval", {
    payload: {
      sessionId: Schema.String,
      requestId: Schema.String,
      allow: Schema.Boolean,
      // The choice picked on an approval a plugin asked for.
      choice: Schema.optional(Schema.String),
    },
    success: Session,
    error: Schema.Union([SessionNotFound, ApprovalNotOpen]),
  }),
  Rpc.make("session.answerQuestion", {
    payload: {
      sessionId: Schema.String,
      requestId: Schema.String,
      answers: Schema.NullOr(Schema.Array(QuestionAnswer)),
    },
    success: Session,
    error: Schema.Union([SessionNotFound, QuestionNotOpen]),
  }),
  // A branch held by another worktree, the checkout included, moves the session there; a remote
  // one (`origin/<name>`) is checked out as a tracking branch.
  Rpc.make("session.pickBranch", {
    payload: { sessionId: Schema.String, name: Schema.String, remote: Schema.Boolean },
    success: Session,
    error: Schema.Union([SessionNotFound, SessionWorking, CheckoutRefused]),
  }),
  // Stops the running turn; the agent keeps its process and the events received so far.
  // A session in background has no turn: the agent stops, which ends its tasks.
  // Does nothing once the agent has started a turn after `turn`; without it, stops the running one.
  Rpc.make("session.interrupt", {
    payload: { sessionId: Schema.String, turn: Schema.optional(Schema.Int) },
    success: Session,
    error: SessionNotFound,
  }),
  // Stops one background task; the agent reports its end, which removes it from the session's list.
  Rpc.make("session.stopTask", {
    payload: { sessionId: Schema.String, taskId: Schema.String },
    success: Schema.Void,
    error: SessionNotFound,
  }),
  // Hides the main agent's to-do list as tool call `toolCallId` left it, until the agent changes it.
  Rpc.make("session.closeTodoList", {
    payload: { sessionId: Schema.String, toolCallId: Schema.String },
    success: Schema.Void,
    error: SessionNotFound,
  }),
  // What a running background command has written so far, its end if it is long; null when the
  // agent no longer runs it, then its item holds the output it ended with.
  Rpc.make("session.taskOutput", {
    payload: { sessionId: Schema.String, taskId: Schema.String },
    success: Schema.NullOr(Schema.String),
  }),
  // The agent commands of the session's harness in its working folder; null when it takes none.
  Rpc.make("session.listAgentCommands", {
    payload: { sessionId: Schema.String },
    success: Schema.NullOr(Schema.Array(AgentCommand)),
    error: Schema.Union([SessionNotFound, AgentCommandsNotListed]),
  }),
  // What the session's harness answers `/usage` with, from a process of its own started in the
  // project folder and stopped after the answer: the session's run and transcript stay as they are.
  Rpc.make("session.readAccountUsage", {
    payload: { sessionId: Schema.String },
    success: Schema.String,
    error: Schema.Union([SessionNotFound, AccountUsageNotRead]),
  }),
  // Stops the running turn so the agent starts a new one with the pending messages.
  Rpc.make("session.sendNow", {
    payload: { sessionId: Schema.String },
    success: Session,
    error: SessionNotFound,
  }),
  Rpc.make("session.withdrawMessage", {
    payload: { sessionId: Schema.String, messageId: Schema.String },
    success: Session,
    error: Schema.Union([SessionNotFound, MessageNotWithdrawn]),
  }),
  // Checks out the default branch in the checkout, then fast-forwards it from origin.
  // Without `localChanges`, a checkout with local changes is refused.
  Rpc.make("session.switchToDefaultBranch", {
    payload: { sessionId: Schema.String, localChanges: Schema.optional(LocalChangesChoice) },
    success: Session,
    error: Schema.Union([
      SessionNotFound,
      SessionAlreadyStarted,
      CheckoutInUse,
      CheckoutHasLocalChanges,
      GitRefused,
    ]),
  }),
  // Fast-forwards the checkout's branch from `origin/<branch>`, never merging nor rebasing.
  Rpc.make("session.fastForward", {
    payload: { sessionId: Schema.String, stash: Schema.optional(Schema.Boolean) },
    success: Session,
    error: Schema.Union([SessionNotFound, SessionAlreadyStarted, CheckoutInUse, GitRefused]),
  }),
  // First every session of the project but the archived ones, read after the server subscribed;
  // then each change.
  Rpc.make("session.watch", {
    payload: { projectPath: Schema.String },
    success: SessionChange,
    stream: true,
  }),
)
