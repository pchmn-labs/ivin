import { Schema } from "effect"
import { Rpc, RpcGroup } from "effect/rpc"
import { Drawing } from "./drawing.ts"

export const ImageMediaType = Schema.Literals([
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/webp",
])
export type ImageMediaType = typeof ImageMediaType.Type

// `number` is unique in the session.
export const ImageRef = Schema.Struct({
  // Names the image's file, so it holds no path separator.
  id: Schema.String.check(Schema.isPattern(/^[A-Za-z0-9-]+$/)),
  number: Schema.Int,
  mediaType: ImageMediaType,
  // The user deleted its file; the message keeps its marker.
  deleted: Schema.optional(Schema.Boolean),
})
export type ImageRef = typeof ImageRef.Type

// `bytes` counts the attached files' copies with the images.
export const ImageSpace = Schema.Struct({
  images: Schema.Int,
  files: Schema.Int,
  bytes: Schema.Int,
})
export type ImageSpace = typeof ImageSpace.Type

export const DeletedImages = Schema.Struct({
  ...ImageSpace.fields,
  imageIds: Schema.Array(Schema.String),
})
export type DeletedImages = typeof DeletedImages.Type

// Each field narrows the images taken; none: every image.
const ImageSelection = {
  olderThanDays: Schema.optional(Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))),
  // Sessions with no tab, archived or not.
  inactiveSessions: Schema.optional(Schema.Boolean),
}

export const ImageData = Schema.Struct({
  ...ImageRef.fields,
  base64: Schema.String,
})
export type ImageData = typeof ImageData.Type

export const SessionImage = Schema.Struct({
  ...ImageRef.fields,
  messageId: Schema.String,
  messageText: Schema.String,
})
export type SessionImage = typeof SessionImage.Type

export const AttachedFileData = Schema.Struct({
  path: Schema.String,
  bytes: Schema.Int,
})

export class AttachedFileRefused extends Schema.TaggedError<AttachedFileRefused>()(
  "AttachedFileRefused",
  {
    name: Schema.String,
    reason: Schema.Literals(["folder", "size", "unreadable"]),
  },
) {}

// `title` is the sending session's at the time it sent, for when it is gone.
export const MessageSender = Schema.Union([
  Schema.TaggedStruct("session", { sessionId: Schema.String, title: Schema.String }),
  Schema.TaggedStruct("plugin", { pluginId: Schema.String }),
  Schema.TaggedStruct("miniApp", { name: Schema.String }),
])
export type MessageSender = typeof MessageSender.Type

// A message the user typed has neither `sender` nor `chainDepth`.
export const SentBy = {
  sender: Schema.optional(MessageSender),
  chainDepth: Schema.optional(Schema.Int),
}

const UserMessageBody = Schema.Struct({
  type: Schema.Literal("user_message"),
  text: Schema.String,
  // Absent on messages stored before images existed.
  images: Schema.optional(Schema.Array(ImageRef)),
  steer: Schema.optional(Schema.Boolean),
  // The message a parent session created this one with.
  opensChild: Schema.optional(Schema.Boolean),
  ...SentBy,
})
// A step of a background subagent names the tool call that started it, and joins that task's run.
const parentToolCallId = { parentToolCallId: Schema.optional(Schema.String) }
const AssistantTextBody = Schema.Struct({
  type: Schema.Literal("assistant_text"),
  text: Schema.String,
  ...parentToolCallId,
})
const ThinkingBody = Schema.Struct({
  type: Schema.Literal("thinking"),
  text: Schema.String,
  // Set by a harness whose thoughts head their own step in a turn's work.
  headsStep: Schema.optional(Schema.Boolean),
  ...parentToolCallId,
})
// A field of a tool call's input whose long text was cut to its start; `size` counts its characters.
export const ShortenedInputField = Schema.Struct({
  // Dotted path from the input, such as `old_string` or `edits.0.new_string`.
  path: Schema.String,
  size: Schema.Int,
})
export type ShortenedInputField = typeof ShortenedInputField.Type

const ToolCallBody = Schema.Struct({
  type: Schema.Literal("tool_call"),
  toolCallId: Schema.String,
  name: Schema.String,
  input: Schema.Unknown,
  inputSizes: Schema.optional(Schema.Array(ShortenedInputField)),
  ...parentToolCallId,
})
const ToolResultBody = Schema.Struct({
  type: Schema.Literal("tool_result"),
  toolCallId: Schema.String,
  output: Schema.String,
  outputSize: Schema.optional(Schema.Int),
  isError: Schema.Boolean,
  ...parentToolCallId,
})
export const ApprovalChoice = Schema.Struct({
  id: Schema.String,
  label: Schema.String,
  // The choice Escape picks, which counts as a deny.
  deny: Schema.optional(Schema.Boolean),
})
export type ApprovalChoice = typeof ApprovalChoice.Type

// An approval a plugin's server half asked for, in place of the agent's tool name and input.
export const PluginApproval = Schema.Struct({
  plugin: Schema.String,
  title: Schema.String,
  detail: Schema.NullOr(Schema.String),
  choices: Schema.Array(ApprovalChoice),
})
export type PluginApproval = typeof PluginApproval.Type

const ApprovalRequestBody = Schema.Struct({
  type: Schema.Literal("approval_request"),
  requestId: Schema.String,
  toolCallId: Schema.NullOr(Schema.String),
  name: Schema.String,
  input: Schema.Unknown,
  asked: Schema.optional(PluginApproval),
})
const ApprovalDecisionBody = Schema.Struct({
  type: Schema.Literal("approval_decision"),
  requestId: Schema.String,
  allow: Schema.Boolean,
  // The id of the plugin's choice picked.
  choice: Schema.optional(Schema.String),
})
export const QuestionOption = Schema.Struct({
  label: Schema.String,
  description: Schema.String,
})
export type QuestionOption = typeof QuestionOption.Type

export const Question = Schema.Struct({
  question: Schema.String,
  header: Schema.String,
  options: Schema.Array(QuestionOption),
  multiSelect: Schema.Boolean,
})
export type Question = typeof Question.Type

// `choices` holds the labels picked, or the user's own text in place of an option.
export const QuestionAnswer = Schema.Struct({
  question: Schema.String,
  choices: Schema.Array(Schema.String),
})
export type QuestionAnswer = typeof QuestionAnswer.Type

const QuestionRequestBody = Schema.Struct({
  type: Schema.Literal("question_request"),
  requestId: Schema.String,
  toolCallId: Schema.NullOr(Schema.String),
  questions: Schema.Array(Question),
})
// `answers: null`: the user declined the questions.
const QuestionAnswerBody = Schema.Struct({
  type: Schema.Literal("question_answer"),
  requestId: Schema.String,
  answers: Schema.NullOr(Schema.Array(QuestionAnswer)),
})
// Request `requestId`'s turn or run ended before the user answered it.
const RequestUnansweredBody = Schema.Struct({
  type: Schema.Literal("request_unanswered"),
  requestId: Schema.String,
})
const StatusBody = Schema.Struct({
  type: Schema.Literal("status"),
  status: Schema.Literals(["running", "idle"]),
})
// One turn's consumption; a session's total is the sum of its usage events.
const UsageBody = Schema.Struct({
  type: Schema.Literal("usage"),
  inputTokens: Schema.Int,
  outputTokens: Schema.Int,
  cacheReadTokens: Schema.Int,
  cacheWriteTokens: Schema.Int,
  costUsd: Schema.NullOr(Schema.Number),
  // Absent on events stored before the context size was kept.
  contextSize: Schema.optional(Schema.NullOr(Schema.Int)),
  model: Schema.optional(Schema.NullOr(Schema.String)),
})
const ContextBody = Schema.Struct({
  type: Schema.Literal("context"),
  tokens: Schema.Int,
  // Cumulative cost of one provider session when the harness reports it in session updates rather than per turn.
  costUsd: Schema.optional(Schema.NullOr(Schema.Number)),
  costSessionId: Schema.optional(Schema.NullOr(Schema.String)),
})
const ErrorBody = Schema.Struct({
  type: Schema.Literal("error"),
  message: Schema.String,
})

// A subagent or a command the agent started in the background; it outlives the turn that started it.
export const TaskKind = Schema.Literals(["agent", "command"])
export type TaskKind = typeof TaskKind.Type

const TaskStartedBody = Schema.Struct({
  type: Schema.Literal("task_started"),
  taskId: Schema.String,
  toolCallId: Schema.String,
  kind: TaskKind,
  description: Schema.String,
  // What a subagent was asked to do.
  prompt: Schema.optional(Schema.String),
})
// `stopped`: the user or the agent stopped it, or the run ended first.
export const TaskOutcome = Schema.Literals(["completed", "failed", "stopped"])
export type TaskOutcome = typeof TaskOutcome.Type

const TaskEndedBody = Schema.Struct({
  type: Schema.Literal("task_ended"),
  taskId: Schema.String,
  outcome: TaskOutcome,
  summary: Schema.String,
  // A command's output as it stood at the end, cut to its last lines; null for a subagent.
  output: Schema.NullOr(Schema.String),
})

// The user stopped a background task; the task's own end comes as `task_ended`.
const taskStopFields = { taskId: Schema.String, description: Schema.String }
const TaskStopBody = Schema.Struct({ type: Schema.Literal("task_stop"), ...taskStopFields })

// The user closed the main agent's unfinished to-do list, as tool call `toolCallId` left it.
const TodoListClosedBody = Schema.Struct({
  type: Schema.Literal("todo_list_closed"),
  toolCallId: Schema.String,
})

// A drawing the agent wrote; one with the title of another of the same turn replaces it.
const DrawingBody = Schema.Struct({ type: Schema.Literal("drawing"), drawing: Drawing })

const InterruptionBody = Schema.Struct({ type: Schema.Literal("interruption") })

const CompactionStartedBody = Schema.Struct({ type: Schema.Literal("compaction_started") })
const CompactionEndedBody = Schema.Struct({
  type: Schema.Literal("compaction_ended"),
  outcome: Schema.Literals(["completed", "failed"]),
  // True when the agent compacted on its own because its context was full.
  auto: Schema.Boolean,
  beforeTokens: Schema.NullOr(Schema.Int),
  afterTokens: Schema.NullOr(Schema.Int),
  // Why a failed compaction failed, as the harness words it.
  reason: Schema.NullOr(Schema.String),
})

const workingFolderFields = {
  path: Schema.String,
  inWorktree: Schema.Boolean,
  branch: Schema.NullOr(Schema.String),
  // `creation`: a new worktree; `choice`: a worktree the user picked before the first message;
  // `adoption`: the agent entered a worktree it made, or left one;
  // `pick`: the folder the user picked after the previous one was deleted;
  // `new_conversation`: the agent would not resume here, so a new conversation took over with the history;
  // `new_conversation_without_history`: the same, with no history the agent could read back.
  cause: Schema.Literals([
    "creation",
    "choice",
    "adoption",
    "branch_picker",
    "pick",
    "new_conversation",
    "new_conversation_without_history",
  ]),
  // False when git does not ignore `.worktrees/`, so the checkout lists it as untracked.
  worktreesIgnored: Schema.Boolean,
}
const WorkingFolderBody = Schema.Struct({
  type: Schema.Literal("working_folder"),
  ...workingFolderFields,
})

export const RunOption = Schema.Literals(["model", "effort", "permissionMode"])
export type RunOption = typeof RunOption.Type

// The names are kept as they read at the change, as the harness may later rename or drop a value.
const runOptionFields = {
  option: RunOption,
  from: Schema.String,
  to: Schema.String,
  fromName: Schema.String,
  toName: Schema.String,
}
const RunOptionBody = Schema.Struct({ type: Schema.Literal("run_option"), ...runOptionFields })

const raw = { raw: Schema.Unknown }
const stored = {
  id: Schema.String,
  sessionId: Schema.String,
  sequence: Schema.Int,
  at: Schema.DateTimeUtcFromMillis,
}

// What a harness emits; the server gives it an id, a session and a sequence when it stores it.
export const HarnessEvent = Schema.Union([
  UserMessageBody.mapFields((f) => ({ ...f, ...raw })),
  AssistantTextBody.mapFields((f) => ({ ...f, ...raw })),
  ThinkingBody.mapFields((f) => ({ ...f, ...raw })),
  ToolCallBody.mapFields((f) => ({ ...f, ...raw })),
  ToolResultBody.mapFields((f) => ({ ...f, ...raw })),
  ApprovalRequestBody.mapFields((f) => ({ ...f, ...raw })),
  ApprovalDecisionBody.mapFields((f) => ({ ...f, ...raw })),
  QuestionRequestBody.mapFields((f) => ({ ...f, ...raw })),
  QuestionAnswerBody.mapFields((f) => ({ ...f, ...raw })),
  RequestUnansweredBody.mapFields((f) => ({ ...f, ...raw })),
  UsageBody.mapFields((f) => ({ ...f, ...raw })),
  ContextBody.mapFields((f) => ({ ...f, ...raw })),
  StatusBody.mapFields((f) => ({ ...f, ...raw })),
  ErrorBody.mapFields((f) => ({ ...f, ...raw })),
  InterruptionBody.mapFields((f) => ({ ...f, ...raw })),
  CompactionStartedBody.mapFields((f) => ({ ...f, ...raw })),
  CompactionEndedBody.mapFields((f) => ({ ...f, ...raw })),
  TaskStartedBody.mapFields((f) => ({ ...f, ...raw })),
  TaskEndedBody.mapFields((f) => ({ ...f, ...raw })),
  WorkingFolderBody.mapFields((f) => ({ ...f, ...raw })),
  RunOptionBody.mapFields((f) => ({ ...f, ...raw })),
  TaskStopBody.mapFields((f) => ({ ...f, ...raw })),
  TodoListClosedBody.mapFields((f) => ({ ...f, ...raw })),
  DrawingBody.mapFields((f) => ({ ...f, ...raw })),
])
export type HarnessEvent = typeof HarnessEvent.Type

// Streamed text of the block being written; never stored, the finished block arrives as an event.
export const HarnessDelta = Schema.Struct({
  type: Schema.Literal("delta"),
  kind: Schema.Literals(["assistant_text", "thinking"]),
  text: Schema.String,
  headsStep: Schema.optional(Schema.Boolean),
})
export type HarnessDelta = typeof HarnessDelta.Type

// Never stored as an event.
export const HarnessProviderSession = Schema.Struct({
  type: Schema.Literal("provider_session"),
  providerSessionId: Schema.String,
})
export type HarnessProviderSession = typeof HarnessProviderSession.Type

// The agent would not resume its conversation in the session's folder and started a new one there. Never stored as an event.
export const HarnessConversationRestarted = Schema.Struct({
  type: Schema.Literal("conversation_restarted"),
  history: Schema.Boolean,
})
export type HarnessConversationRestarted = typeof HarnessConversationRestarted.Type

// The agent took in a message sent while it worked. Never stored as an event.
export const HarnessMessageRead = Schema.Struct({
  type: Schema.Literal("message_read"),
  messageId: Schema.String,
})
export type HarnessMessageRead = typeof HarnessMessageRead.Type

// The file a running task writes its output to. Never stored as an event.
export const HarnessTaskOutputFile = Schema.Struct({
  type: Schema.Literal("task_output_file"),
  taskId: Schema.String,
  path: Schema.String,
})
export type HarnessTaskOutputFile = typeof HarnessTaskOutputFile.Type

// Never stored as an event.
export const HarnessPromptSuggestion = Schema.Struct({
  type: Schema.Literal("prompt_suggestion"),
  text: Schema.String,
})
export type HarnessPromptSuggestion = typeof HarnessPromptSuggestion.Type

export const HarnessOutput = Schema.Union([
  HarnessEvent,
  HarnessDelta,
  HarnessProviderSession,
  HarnessMessageRead,
  HarnessTaskOutputFile,
  HarnessPromptSuggestion,
  HarnessConversationRestarted,
])
export type HarnessOutput = typeof HarnessOutput.Type

export const TranscriptEvent = Schema.Union([
  UserMessageBody.mapFields((f) => ({ ...f, ...stored })),
  AssistantTextBody.mapFields((f) => ({ ...f, ...stored })),
  ThinkingBody.mapFields((f) => ({ ...f, ...stored })),
  ToolCallBody.mapFields((f) => ({ ...f, ...stored })),
  ToolResultBody.mapFields((f) => ({ ...f, ...stored })),
  ApprovalRequestBody.mapFields((f) => ({ ...f, ...stored })),
  ApprovalDecisionBody.mapFields((f) => ({ ...f, ...stored })),
  QuestionRequestBody.mapFields((f) => ({ ...f, ...stored })),
  QuestionAnswerBody.mapFields((f) => ({ ...f, ...stored })),
  RequestUnansweredBody.mapFields((f) => ({ ...f, ...stored })),
  UsageBody.mapFields((f) => ({ ...f, ...stored })),
  ContextBody.mapFields((f) => ({ ...f, ...stored })),
  StatusBody.mapFields((f) => ({ ...f, ...stored })),
  ErrorBody.mapFields((f) => ({ ...f, ...stored })),
  InterruptionBody.mapFields((f) => ({ ...f, ...stored })),
  CompactionStartedBody.mapFields((f) => ({ ...f, ...stored })),
  CompactionEndedBody.mapFields((f) => ({ ...f, ...stored })),
  TaskStartedBody.mapFields((f) => ({ ...f, ...stored })),
  TaskEndedBody.mapFields((f) => ({ ...f, ...stored })),
  WorkingFolderBody.mapFields((f) => ({ ...f, ...stored })),
  RunOptionBody.mapFields((f) => ({ ...f, ...stored })),
  TaskStopBody.mapFields((f) => ({ ...f, ...stored })),
  TodoListClosedBody.mapFields((f) => ({ ...f, ...stored })),
  DrawingBody.mapFields((f) => ({ ...f, ...stored })),
])
export type TranscriptEvent = typeof TranscriptEvent.Type

const typesOf = <T extends string>(union: { readonly members: readonly unknown[] }) =>
  union.members.map(
    (member) => (member as { fields: { type: { literal: T } } }).fields.type.literal,
  )

export const transcriptEventTypes = typesOf<TranscriptEvent["type"]>(TranscriptEvent)

const itemFields = {
  id: Schema.String,
  sessionId: Schema.String,
  position: Schema.Int,
  // Epoch milliseconds of the event that opened the item.
  at: Schema.Number,
}

// What a tool does, as its harness classifies it; `other` for a tool the harness does not know.
export const ToolKind = Schema.Literals([
  "command",
  "read",
  "edit",
  "search",
  "skill",
  "agent",
  // Changes the agent's to-do list.
  "todo",
  "other",
])
export type ToolKind = typeof ToolKind.Type

export const MessageItem = Schema.Struct({
  ...itemFields,
  ...parentToolCallId,
  type: Schema.Literal("message"),
  role: Schema.Literals(["user", "assistant"]),
  text: Schema.String,
  images: Schema.Array(ImageRef),
  steer: Schema.Boolean,
  sender: Schema.optional(MessageSender),
  opensChild: Schema.optional(Schema.Boolean),
})
export const ThinkingItem = Schema.Struct({
  ...itemFields,
  type: Schema.Literal("thinking"),
  text: Schema.String,
  headsStep: Schema.optional(Schema.Boolean),
  ...parentToolCallId,
})
// The file an Edit, MultiEdit or Write call changed, with the counts a closed row shows.
export const ToolCallFileChange = Schema.Struct({
  path: Schema.String,
  added: Schema.Int,
  removed: Schema.Int,
  created: Schema.NullOr(Schema.Boolean),
})
export type ToolCallFileChange = typeof ToolCallFileChange.Type

export const TodoStatus = Schema.Literals(["pending", "in_progress", "completed", "cancelled"])
export type TodoStatus = typeof TodoStatus.Type

export const Todo = Schema.Struct({
  // The same in each version of one agent's list.
  id: Schema.String,
  text: Schema.String,
  status: TodoStatus,
})
export type Todo = typeof Todo.Type

export const ToolCallItem = Schema.Struct({
  ...itemFields,
  type: Schema.Literal("tool_call"),
  toolCallId: Schema.String,
  name: Schema.String,
  kind: ToolKind,
  // Long strings in the input are cut to their start, their lengths listed in `inputSizes`.
  input: Schema.Unknown,
  inputSizes: Schema.optional(Schema.Array(ShortenedInputField)),
  status: Schema.Literals(["running", "done", "error"]),
  // The start of the output when it was shortened; the whole output otherwise.
  output: Schema.NullOr(Schema.String),
  // Characters in the whole output; absent on an item sent before this field existed.
  outputSize: Schema.optional(Schema.Int),
  // Null when the call changed no file; absent on an item sent before this field existed.
  fileChange: Schema.optional(Schema.NullOr(ToolCallFileChange)),
  // The agent's whole to-do list after this call, when the call changed it.
  todos: Schema.optional(Schema.Array(Todo)),
  // The list since then, when another agent changed one of its to-dos.
  latestTodos: Schema.optional(Schema.Array(Todo)),
  // The user closed the list as this call left it.
  todosClosed: Schema.optional(Schema.Boolean),
  ...parentToolCallId,
})
export type ToolCallItem = typeof ToolCallItem.Type

export const ApprovalItem = Schema.Struct({
  ...itemFields,
  type: Schema.Literal("approval"),
  requestId: Schema.String,
  toolCallId: Schema.NullOr(Schema.String),
  name: Schema.String,
  input: Schema.Unknown,
  decision: Schema.NullOr(Schema.Literals(["allow", "deny", "unanswered"])),
  asked: Schema.optional(PluginApproval),
  choice: Schema.optional(Schema.String),
})

export const QuestionItem = Schema.Struct({
  ...itemFields,
  type: Schema.Literal("question"),
  requestId: Schema.String,
  toolCallId: Schema.NullOr(Schema.String),
  questions: Schema.Array(Question),
  status: Schema.Literals(["open", "answered", "declined", "unanswered"]),
  answers: Schema.Array(QuestionAnswer),
})

export const UsageItem = Schema.Struct({
  ...itemFields,
  type: Schema.Literal("usage"),
  inputTokens: Schema.Int,
  outputTokens: Schema.Int,
  costUsd: Schema.NullOr(Schema.Number),
})

export const ErrorItem = Schema.Struct({
  ...itemFields,
  type: Schema.Literal("error"),
  message: Schema.String,
})

export const InterruptionItem = Schema.Struct({
  ...itemFields,
  type: Schema.Literal("interruption"),
})

export const CompactionItem = Schema.Struct({
  ...itemFields,
  type: Schema.Literal("compaction"),
  status: Schema.Literals(["running", "completed", "failed"]),
  auto: Schema.Boolean,
  beforeTokens: Schema.NullOr(Schema.Int),
  afterTokens: Schema.NullOr(Schema.Int),
  reason: Schema.NullOr(Schema.String),
})

export const TaskItem = Schema.Struct({
  ...itemFields,
  type: Schema.Literal("task"),
  taskId: Schema.String,
  toolCallId: Schema.String,
  kind: TaskKind,
  description: Schema.String,
  prompt: Schema.optional(Schema.String),
  status: Schema.Literals(["running", "completed", "failed", "stopped"]),
  summary: Schema.NullOr(Schema.String),
  output: Schema.NullOr(Schema.String),
})

export const WorkingFolderItem = Schema.Struct({
  ...itemFields,
  type: Schema.Literal("working_folder"),
  ...workingFolderFields,
})

export const RunOptionItem = Schema.Struct({
  ...itemFields,
  type: Schema.Literal("run_option"),
  ...runOptionFields,
})

export const TaskStopItem = Schema.Struct({
  ...itemFields,
  type: Schema.Literal("task_stop"),
  ...taskStopFields,
})

export const DrawingItem = Schema.Struct({
  ...itemFields,
  type: Schema.Literal("drawing"),
  drawing: Drawing,
})

export const TranscriptItem = Schema.Union([
  MessageItem,
  ThinkingItem,
  ToolCallItem,
  ApprovalItem,
  QuestionItem,
  UsageItem,
  ErrorItem,
  InterruptionItem,
  CompactionItem,
  TaskItem,
  WorkingFolderItem,
  RunOptionItem,
  TaskStopItem,
  DrawingItem,
])
export type TranscriptItem = typeof TranscriptItem.Type

export const transcriptItemTypes = typesOf<TranscriptItem["type"]>(TranscriptItem)

export const UserMessageEntry = Schema.Struct({
  id: Schema.String,
  position: Schema.Int,
  text: Schema.String,
  // The start of the agent's last message in the turn; null while it has none.
  lastAgentMessage: Schema.NullOr(Schema.String),
})
export type UserMessageEntry = typeof UserMessageEntry.Type

// A message this session exchanged with another one, the peer.
export const SessionMessage = Schema.Struct({
  id: Schema.String,
  position: Schema.Int,
  at: Schema.Number,
  peerId: Schema.String,
  // The peer's title when it wrote; null on a message sent to it.
  peerTitle: Schema.NullOr(Schema.String),
  direction: Schema.Literals(["sent", "received"]),
  text: Schema.String,
})
export type SessionMessage = typeof SessionMessage.Type

export const SentMessage = Schema.Struct({
  id: Schema.String,
  sessionId: Schema.String,
  text: Schema.String,
  images: Schema.Array(ImageRef),
})
export type SentMessage = typeof SentMessage.Type

export const TranscriptPage = Schema.Struct({
  items: Schema.Array(TranscriptItem),
  hasBefore: Schema.Boolean,
  hasAfter: Schema.Boolean,
})
export type TranscriptPage = typeof TranscriptPage.Type

// Null while the session has no model request. Input, output, cache and cost sum its `usage` events.
export const SessionUsage = Schema.NullOr(
  Schema.Struct({
    // Null when the agent compacted its context after it last reported the size.
    contextTokens: Schema.NullOr(Schema.Int),
    contextSize: Schema.NullOr(Schema.Int),
    model: Schema.NullOr(Schema.String),
    inputTokens: Schema.Int,
    outputTokens: Schema.Int,
    cacheReadTokens: Schema.Int,
    cacheWriteTokens: Schema.Int,
    costUsd: Schema.NullOr(Schema.Number),
  }),
)
export type SessionUsage = typeof SessionUsage.Type

export const TranscriptItemChange = Schema.Union([
  Schema.Struct({ type: Schema.Literal("page"), page: TranscriptPage }),
  Schema.Struct({ type: Schema.Literal("upsert"), item: TranscriptItem }),
  // Text to append to item `itemId`, created at `position` if the renderer doesn't hold it yet.
  Schema.Struct({
    type: Schema.Literal("delta"),
    sessionId: Schema.String,
    itemId: Schema.String,
    position: Schema.Int,
    kind: Schema.Literals(["message", "thinking"]),
    text: Schema.String,
    headsStep: Schema.optional(Schema.Boolean),
  }),
  // Every item at `position` or after it is gone, the streamed ones included.
  Schema.Struct({
    type: Schema.Literal("truncate"),
    sessionId: Schema.String,
    position: Schema.Int,
  }),
])
export type TranscriptItemChange = typeof TranscriptItemChange.Type
export type TranscriptDelta = Extract<TranscriptItemChange, { type: "delta" }>

// Also for a subagent's step, which no page of the transcript holds.
export class TranscriptItemNotFound extends Schema.TaggedError<TranscriptItemNotFound>()(
  "TranscriptItemNotFound",
  { sessionId: Schema.String, itemId: Schema.String },
) {}

export const TranscriptRpcs = RpcGroup.make(
  // `position: null` anchors the page at the end of the transcript.
  Rpc.make("transcript.getItems", {
    payload: {
      sessionId: Schema.String,
      position: Schema.NullOr(Schema.Int),
      before: Schema.Int,
      after: Schema.Int,
    },
    success: TranscriptPage,
  }),
  Rpc.make("transcript.getItemPosition", {
    payload: { sessionId: Schema.String, itemId: Schema.String },
    success: Schema.Int,
    error: TranscriptItemNotFound,
  }),
  // First element: the last `before` items, read after the server subscribed; then upserts.
  Rpc.make("transcript.watchItems", {
    payload: { sessionId: Schema.String, before: Schema.Int },
    success: TranscriptItemChange,
    stream: true,
  }),
  // First element: the session's usage so far; then its new total after each `usage` or `context` event.
  Rpc.make("transcript.watchUsage", {
    payload: { sessionId: Schema.String },
    success: SessionUsage,
    stream: true,
  }),
  // The steps of the background subagent started by tool call `toolCallId`, in order.
  Rpc.make("transcript.getTaskItems", {
    payload: { sessionId: Schema.String, toolCallId: Schema.String },
    success: Schema.Array(TranscriptItem),
  }),
  // The tool call as stored, with its whole output and input.
  Rpc.make("transcript.getToolCall", {
    payload: { sessionId: Schema.String, itemId: Schema.String },
    success: ToolCallItem,
    error: TranscriptItemNotFound,
  }),
  // Every image the user sent in the session, in transcript order.
  Rpc.make("transcript.listImages", {
    payload: { sessionId: Schema.String },
    success: Schema.Array(SessionImage),
  }),
  // Every user message that opens a turn, in transcript order, whether its page is loaded or not.
  Rpc.make("transcript.listUserMessages", {
    payload: { sessionId: Schema.String },
    success: Schema.Array(UserMessageEntry),
  }),
  // Every message the session exchanged with another one, whole and in transcript order.
  Rpc.make("transcript.listSessionMessages", {
    payload: { sessionId: Schema.String, peerId: Schema.String },
    success: Schema.Array(SessionMessage),
  }),
  // The user's last messages in every session of the project, steers included, newest first.
  Rpc.make("transcript.listSentMessages", {
    payload: { projectPath: Schema.String },
    success: Schema.Array(SentMessage),
  }),
  // The images not deleted that the selection takes, and the size of their files.
  Rpc.make("transcript.getImageSpace", {
    payload: ImageSelection,
    success: ImageSpace,
  }),
  // Copies the file at `path` beside the database, for a message of the session to name.
  Rpc.make("transcript.attachFile", {
    payload: { sessionId: Schema.String, path: Schema.String },
    success: AttachedFileData,
    error: AttachedFileRefused,
  }),
  // Returns what it freed.
  Rpc.make("transcript.deleteImages", {
    payload: ImageSelection,
    success: DeletedImages,
  }),
)
