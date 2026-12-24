import type { TodoChange, ToolOutcome, ToolUse } from "@ivin/harness"
import { fileChangeOf } from "@ivin/plugin-api/file-changes"
import type {
  HarnessEvent,
  ToolKind,
  TranscriptEvent,
  TranscriptItem,
} from "@ivin/contracts/transcript"
import { applyTodoChange, hasTodosLeft } from "./todo-list.ts"

type MessageItem = Extract<TranscriptItem, { type: "message" }>
type ToolCallItem = Extract<TranscriptItem, { type: "tool_call" }>
type ApprovalItem = Extract<TranscriptItem, { type: "approval" }>
type QuestionItem = Extract<TranscriptItem, { type: "question" }>
type TaskItem = Extract<TranscriptItem, { type: "task" }>
type DrawingItem = Extract<TranscriptItem, { type: "drawing" }>
type CompactionItem = Extract<TranscriptItem, { type: "compaction" }>

// Bump when a change to these rules alters items already stored, so they are derived again.
export const ITEMS_VERSION = 4

// How the session's harness classifies its tool calls.
export interface HarnessTools {
  readonly toolKind: (name: string) => ToolKind
  readonly todoChange: (call: ToolUse, result: ToolOutcome) => TodoChange | null
}

export interface ItemState {
  readonly openMessage: MessageItem | null
  readonly openToolCalls: ReadonlyMap<string, ToolCallItem>
  readonly openRequests: ReadonlyMap<string, ApprovalItem | QuestionItem>
  readonly openTasks: ReadonlyMap<string, TaskItem>
  readonly openCompaction: CompactionItem | null
  readonly failedCompactionReason: string | null
  // Each agent's last call that holds its to-do list, by the call that started the agent.
  readonly todoLists: ReadonlyMap<string, ToolCallItem>
  // Where the last message that opens a turn is.
  readonly turnAt: number
  // The turn's drawings, by title.
  readonly drawings: ReadonlyMap<string, DrawingItem>
}

export const MAIN_AGENT = ""

export const emptyItemState: ItemState = {
  openMessage: null,
  openToolCalls: new Map(),
  openRequests: new Map(),
  openTasks: new Map(),
  openCompaction: null,
  failedCompactionReason: null,
  todoLists: new Map(),
  turnAt: 0,
  drawings: new Map(),
}

// A harness can share one list between its agents: a to-do belongs to the agent whose call created it.
const agentOf = (state: ItemState, call: ToolCallItem, change: TodoChange) => {
  const own = call.parentToolCallId ?? MAIN_AGENT
  if (change.type === "list" || change.type === "add") return own
  const holds = (list: ToolCallItem | undefined) =>
    listNow(list).some((todo) => todo.id === change.id)
  if (holds(state.todoLists.get(own))) return own
  return [...state.todoLists]
    .toSorted(([, a], [, b]) => b.position - a.position)
    .find(([, list]) => holds(list))?.[0]
}

const listNow = (call: ToolCallItem | undefined) => call?.latestTodos ?? call?.todos ?? []

const withTodos = (state: ItemState, call: ToolCallItem, change: TodoChange) => {
  const agent = agentOf(state, call, change)
  if (agent === undefined) return { state, item: call }
  const last = state.todoLists.get(agent)
  // A list with nothing left went with its turn, so the to-dos of a later turn make a new one.
  const gone =
    agent === MAIN_AGENT &&
    change.type === "add" &&
    last !== undefined &&
    last.position < state.turnAt &&
    !hasTodosLeft(listNow(last))
  const todos = applyTodoChange(gone ? [] : listNow(last), change, call.id)
  const own = agent === (call.parentToolCallId ?? MAIN_AGENT)
  const item: ToolCallItem = own ? { ...call, todos } : call
  // Results can come out of order, and the agent's last call is the one that holds its list.
  const late = own && last !== undefined && last.position > call.position
  if (late && change.type === "list") return { state, item }
  const { todosClosed: _, ...holder } =
    own && !late
      ? item
      : late && last.latestTodos === undefined
        ? { ...last, todos }
        : { ...last!, latestTodos: todos }
  return {
    state: { ...state, todoLists: new Map(state.todoLists).set(agent, holder) },
    item,
    ...(holder.id === item.id ? {} : { list: holder }),
  }
}

const openRequest = (state: ItemState, item: ApprovalItem | QuestionItem): ItemState => ({
  ...state,
  openMessage: null,
  openRequests: new Map(state.openRequests).set(item.requestId, item),
})

const closeRequest = (state: ItemState, requestId: string): ItemState => {
  const openRequests = new Map(state.openRequests)
  openRequests.delete(requestId)
  return { ...state, openRequests }
}

export const applyEvent = (
  state: ItemState,
  event: TranscriptEvent,
  tools: HarnessTools,
): {
  readonly state: ItemState
  readonly item: TranscriptItem | null
  // An earlier call whose to-do list the event changed too.
  readonly list?: ToolCallItem
} => {
  const base = {
    id: event.id,
    sessionId: event.sessionId,
    position: event.sequence,
    at: event.at.epochMilliseconds,
  }
  switch (event.type) {
    case "user_message": {
      const item: MessageItem = {
        ...base,
        type: "message",
        role: "user",
        text: event.text,
        images: event.images ?? [],
        steer: event.steer ?? false,
        ...(event.sender === undefined ? {} : { sender: event.sender }),
        ...(event.opensChild === undefined ? {} : { opensChild: event.opensChild }),
      }
      return {
        state: {
          ...state,
          openMessage: null,
          failedCompactionReason: null,
          turnAt: item.steer ? state.turnAt : item.position,
          drawings: item.steer ? state.drawings : new Map(),
        },
        item,
      }
    }
    // A subagent's steps never join the agent's own open message, nor close it.
    case "assistant_text": {
      if (event.parentToolCallId) {
        const item: MessageItem = {
          ...base,
          type: "message",
          role: "assistant",
          text: event.text,
          images: [],
          steer: false,
          parentToolCallId: event.parentToolCallId,
        }
        return { state, item }
      }
      if (state.failedCompactionReason === event.text)
        return { state: { ...state, failedCompactionReason: null }, item: null }
      const item: MessageItem = state.openMessage
        ? { ...state.openMessage, text: `${state.openMessage.text}\n\n${event.text}` }
        : {
            ...base,
            type: "message",
            role: "assistant",
            text: event.text,
            images: [],
            steer: false,
          }
      return { state: { ...state, openMessage: item }, item }
    }
    case "thinking": {
      const item: TranscriptItem = {
        ...base,
        type: "thinking",
        text: event.text,
        ...(event.headsStep ? { headsStep: true } : {}),
        ...(event.parentToolCallId ? { parentToolCallId: event.parentToolCallId } : {}),
      }
      return { state: event.parentToolCallId ? state : { ...state, openMessage: null }, item }
    }
    case "tool_call": {
      const item: ToolCallItem = {
        ...base,
        type: "tool_call",
        toolCallId: event.toolCallId,
        name: event.name,
        kind: tools.toolKind(event.name),
        input: event.input,
        status: "running",
        output: null,
        ...(event.parentToolCallId ? { parentToolCallId: event.parentToolCallId } : {}),
      }
      const openToolCalls = new Map(state.openToolCalls).set(event.toolCallId, item)
      const openMessage = event.parentToolCallId ? state.openMessage : null
      return { state: { ...state, openMessage, openToolCalls }, item }
    }
    case "tool_result": {
      const call = state.openToolCalls.get(event.toolCallId)
      if (!call) return { state, item: null }
      const status = event.isError ? "error" : "done"
      const change = fileChangeOf({
        name: call.name,
        input: call.input,
        status,
        output: event.output,
      })
      const item: ToolCallItem = {
        ...call,
        status,
        output: event.output,
        ...(change === null ? {} : { fileChange: change }),
      }
      const openToolCalls = new Map(state.openToolCalls)
      openToolCalls.delete(event.toolCallId)
      const next = { ...state, openToolCalls }
      const todoChange = event.isError ? null : tools.todoChange(call, { output: event.output })
      return todoChange === null ? { state: next, item } : withTodos(next, item, todoChange)
    }
    case "todo_list_closed": {
      const list = state.todoLists.get(MAIN_AGENT)
      // The agent changed the list before the close arrived.
      if (list?.toolCallId !== event.toolCallId) return { state, item: null }
      const item: ToolCallItem = { ...list, todosClosed: true }
      return {
        state: { ...state, todoLists: new Map(state.todoLists).set(MAIN_AGENT, item) },
        item,
      }
    }
    case "drawing": {
      const shown = state.drawings.get(event.drawing.title)
      const item: DrawingItem = {
        ...(shown ?? { ...base, type: "drawing" as const }),
        drawing: event.drawing,
      }
      return {
        state: { ...state, drawings: new Map(state.drawings).set(event.drawing.title, item) },
        item,
      }
    }
    case "approval_request": {
      const item: ApprovalItem = {
        ...base,
        type: "approval",
        requestId: event.requestId,
        toolCallId: event.toolCallId,
        name: event.name,
        input: event.input,
        decision: null,
        ...(event.asked === undefined ? {} : { asked: event.asked }),
      }
      return { state: openRequest(state, item), item }
    }
    case "approval_decision": {
      const request = state.openRequests.get(event.requestId)
      if (request?.type !== "approval") return { state, item: null }
      const item: ApprovalItem = {
        ...request,
        decision: event.allow ? "allow" : "deny",
        ...(event.choice === undefined ? {} : { choice: event.choice }),
      }
      return { state: closeRequest(state, event.requestId), item }
    }
    case "question_request": {
      const item: QuestionItem = {
        ...base,
        type: "question",
        requestId: event.requestId,
        toolCallId: event.toolCallId,
        questions: event.questions,
        status: "open",
        answers: [],
      }
      return { state: openRequest(state, item), item }
    }
    case "question_answer": {
      const request = state.openRequests.get(event.requestId)
      if (request?.type !== "question") return { state, item: null }
      const item: QuestionItem =
        event.answers === null
          ? { ...request, status: "declined" }
          : { ...request, status: "answered", answers: event.answers }
      return { state: closeRequest(state, event.requestId), item }
    }
    case "request_unanswered": {
      const request = state.openRequests.get(event.requestId)
      if (!request) return { state, item: null }
      const item: ApprovalItem | QuestionItem =
        request.type === "approval"
          ? { ...request, decision: "unanswered" }
          : { ...request, status: "unanswered" }
      return { state: closeRequest(state, event.requestId), item }
    }
    case "usage": {
      const item: TranscriptItem = {
        ...base,
        type: "usage",
        inputTokens: event.inputTokens,
        outputTokens: event.outputTokens,
        costUsd: event.costUsd,
      }
      return { state, item }
    }
    case "error": {
      const item: TranscriptItem = { ...base, type: "error", message: event.message }
      return { state: { ...state, openMessage: null }, item }
    }
    case "interruption": {
      const item: TranscriptItem = { ...base, type: "interruption" }
      return { state: { ...state, openMessage: null }, item }
    }
    case "compaction_started": {
      if (state.openCompaction) return { state, item: null }
      const item: CompactionItem = {
        ...base,
        type: "compaction",
        status: "running",
        auto: false,
        beforeTokens: null,
        afterTokens: null,
        reason: null,
      }
      return { state: { ...state, openMessage: null, openCompaction: item }, item }
    }
    case "compaction_ended": {
      // An auto compaction can end with no start line before it.
      const open = state.openCompaction
      const item: CompactionItem = {
        ...(open ?? { ...base, type: "compaction" as const }),
        status: event.outcome,
        auto: event.auto,
        beforeTokens: event.beforeTokens,
        afterTokens: event.afterTokens,
        reason: event.reason,
      }
      const failedCompactionReason = event.outcome === "failed" ? event.reason : null
      return {
        state: { ...state, openMessage: null, openCompaction: null, failedCompactionReason },
        item,
      }
    }
    case "task_started": {
      const item: TaskItem = {
        ...base,
        type: "task",
        taskId: event.taskId,
        toolCallId: event.toolCallId,
        kind: event.kind,
        description: event.description,
        ...(event.prompt !== undefined ? { prompt: event.prompt } : {}),
        status: "running",
        summary: null,
        output: null,
      }
      const openTasks = new Map(state.openTasks).set(event.taskId, item)
      return { state: { ...state, openTasks }, item }
    }
    case "task_ended": {
      const task = state.openTasks.get(event.taskId)
      if (!task) return { state, item: null }
      const item: TaskItem = {
        ...task,
        status: event.outcome,
        summary: event.summary,
        output: event.output,
      }
      const openTasks = new Map(state.openTasks)
      openTasks.delete(event.taskId)
      return { state: { ...state, openTasks }, item }
    }
    case "working_folder":
    case "run_option":
    case "task_stop": {
      const { id: _id, sessionId: _s, sequence: _q, at: _at, ...change } = event
      const item: TranscriptItem = { ...base, ...change }
      return { state: { ...state, openMessage: null }, item }
    }
    case "context":
      return { state, item: null }
    case "status": {
      if (event.status !== "idle") return { state, item: null }
      // A turn that ends in the middle of a compaction, such as a stopped run, leaves it failed.
      const open = state.openCompaction
      const item: CompactionItem | null = open ? { ...open, status: "failed" } : null
      return { state: { ...state, openMessage: null, openCompaction: null }, item }
    }
  }
}

// The items `events` create or change after `state`, each in its last form, by position.
export const replay = (
  events: readonly TranscriptEvent[],
  tools: HarnessTools,
  from: ItemState = emptyItemState,
): { readonly items: TranscriptItem[]; readonly state: ItemState } => {
  const byId = new Map<string, TranscriptItem>()
  let state = from
  for (const event of events) {
    const next = applyEvent(state, event, tools)
    state = next.state
    if (next.list) byId.set(next.list.id, next.list)
    if (next.item) byId.set(next.item.id, next.item)
  }
  return { items: [...byId.values()].toSorted((a, b) => a.position - b.position), state }
}

// Closes each open request; an approval's tool call never ran, so it fails rather than spin.
export const unansweredEvents = (state: ItemState): HarnessEvent[] =>
  [...state.openRequests.values()].flatMap((request): HarnessEvent[] => {
    const closed: HarnessEvent = {
      type: "request_unanswered",
      requestId: request.requestId,
      raw: null,
    }
    const call =
      request.type === "approval" && request.toolCallId !== null
        ? state.openToolCalls.get(request.toolCallId)
        : undefined
    if (!call) return [closed]
    return [
      closed,
      {
        type: "tool_result",
        toolCallId: call.toolCallId,
        output: "Not run: the approval was not answered.",
        isError: true,
        raw: null,
      },
    ]
  })

// Ends each open task as stopped, and fails the calls its subagent left running, so none spins for good.
export const stoppedTaskEvents = (state: ItemState): HarnessEvent[] =>
  [...state.openTasks.values()].flatMap((task): HarnessEvent[] => [
    ...[...state.openToolCalls.values()]
      .filter((call) => call.parentToolCallId === task.toolCallId)
      .map((call): HarnessEvent => ({
        type: "tool_result",
        toolCallId: call.toolCallId,
        output: "Stopped.",
        isError: true,
        parentToolCallId: task.toolCallId,
        raw: null,
      })),
    {
      type: "task_ended",
      taskId: task.taskId,
      outcome: "stopped",
      summary: "",
      output: null,
      raw: null,
    },
  ])
