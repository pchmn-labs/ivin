import type { Todo, ToolKind, TranscriptItem } from "@ivin/contracts/transcript"
import { sessionMessageOf } from "@ivin/contracts/session-message"
import { concernsTheUser, exchangesOf, type SessionExchange } from "./session-exchanges.ts"
import { isTodoCall, todoOutline, type TodoOutline, type TodoVersion } from "./todo-outline.ts"

type MessageItem = Extract<TranscriptItem, { type: "message" }>
type ToolCallItem = Extract<TranscriptItem, { type: "tool_call" }>
type DrawingItem = Extract<TranscriptItem, { type: "drawing" }>
type ThinkingItem = Extract<TranscriptItem, { type: "thinking" }>

export type TranscriptRow =
  | { readonly type: "item"; readonly id: string; readonly opensTurn?: true }
  | (SessionExchange & { readonly type: "exchange"; readonly opensTurn?: true })
  | {
      readonly type: "work"
      readonly id: string
      readonly itemIds: ReadonlyArray<string>
      // Every item of the turn, its user message and its answer included, to time it.
      readonly turnIds: ReadonlyArray<string>
      // Drawn in this row, so the turn ending adds no row.
      readonly answerIds: ReadonlyArray<string>
      // A stopped task's line can come after the answer's last agent message.
      readonly lastAnswerMessageId?: string
      // The main agent's to-do list is as this turn left it.
      readonly holdsTodos?: true
      // The messages this turn exchanged with other sessions, when none of theirs opened a turn since.
      readonly exchanges?: ReadonlyArray<SessionExchange>
    }

// A subagent's steps show in its task's sheet; the server's page leaves them out too.
export const isSubagentStep = (item: TranscriptItem) =>
  "parentToolCallId" in item && item.parentToolCallId !== undefined

const isDrawing = (item: TranscriptItem): item is DrawingItem => item.type === "drawing"

const isAssistantText = (item: TranscriptItem): item is MessageItem =>
  item.type === "message" && item.role === "assistant"
const isSteer = (item: TranscriptItem) =>
  item.type === "message" && item.role === "user" && item.steer
// An agent asked not to send its thinking text sends thinking items with none.
export const isShownThinking = (item: TranscriptItem) =>
  item.type === "thinking" && item.text.trim() !== ""
const isWork = (item: TranscriptItem) =>
  item.type === "tool_call" || item.type === "approval" || isSteer(item) || isShownThinking(item)
const isUserMessage = (item: TranscriptItem) =>
  item.type === "message" && item.role === "user" && !item.steer
const isCompactCommand = (item: TranscriptItem) =>
  item.type === "message" && /^\/compact(\s|$)/.test(item.text)

// Where a turn's work ends. An agent can check its last to-do off after it wrote its answer.
const workEnd = (items: ReadonlyArray<TranscriptItem>) => {
  const last = items.findLastIndex(isWork)
  if (items.slice(last + 1).some(isAssistantText)) return last
  // A turn cut short after a change of the list has no answer.
  if (items.some((item) => item.type === "interruption" || item.type === "error")) return last
  let end = last
  while (end >= 0 && (isTodoCall(items[end]!) || items[end]!.type === "usage")) end--
  return end >= 0 && isAssistantText(items[end]!)
    ? items.slice(0, end + 1).findLastIndex(isWork)
    : last
}

// Items before the first user message are a turn cut by paging.
// The last turn gets a work row before its first tool call, for the line that says the agent works.
export const transcriptRows = (all: ReadonlyArray<TranscriptItem>): TranscriptRow[] => {
  const rows: TranscriptRow[] = []
  const turns: TranscriptItem[][] = []
  // The agent's questions show in place of the tool call that asked them.
  const asked = new Set(all.flatMap((item) => (item.type === "question" ? [item.toolCallId] : [])))
  // A task shows in the fold, not in the turns.
  const items = all.filter(
    (item) =>
      item.type !== "task" &&
      !isSubagentStep(item) &&
      (item.type !== "tool_call" || !asked.has(item.toolCallId)),
  )
  for (const item of items) {
    if (isUserMessage(item) || turns.length === 0) turns.push([item])
    else turns.at(-1)!.push(item)
  }
  const list = items.findLast((item) => isTodoCall(item) && item.todos !== undefined)
  // `before`: turns another session opened, whose work and answers join the last one's work.
  const pushTurn = (
    before: ReadonlyArray<ReadonlyArray<TranscriptItem>>,
    turn: ReadonlyArray<TranscriptItem>,
    exchanges: ReadonlyArray<SessionExchange>,
  ) => {
    const user = isUserMessage(turn[0]!) ? turn[0]! : null
    const rest = user ? turn.slice(1) : turn
    const lastWork = workEnd(rest)
    const worked = [
      ...before.flatMap((earlier) => earlier.filter((item) => !isUserMessage(item))),
      ...rest.slice(0, lastWork + 1),
    ].filter((item) => !isSteer(item) || sessionMessageOf(item) === null)
    const ending = rest.slice(lastWork + 1)
    // The user reads a drawing as part of the answer, so it does not fold with the work.
    const answer = [
      ...worked.filter(isDrawing),
      ...ending.filter((item) => item.type !== "usage" && !isTodoCall(item)),
    ]
    const lastAnswerMessageId = answer.findLast(isAssistantText)?.id
    const all = [...before.flat(), ...turn]
    if (before.length > 0 || rest.some(isWork) || (user && !isCompactCommand(user))) {
      rows.push({
        type: "work",
        id: `work:${turn[0]!.id}`,
        itemIds: [...worked.filter((item) => !isDrawing(item)), ...ending.filter(isTodoCall)]
          .filter(
            (item) => item.type !== "usage" && (item.type !== "thinking" || isShownThinking(item)),
          )
          .map((item) => item.id),
        turnIds: all.map((item) => item.id),
        answerIds: answer.map((item) => item.id),
        ...(lastAnswerMessageId !== undefined && { lastAnswerMessageId }),
        ...(list !== undefined && all.includes(list) && { holdsTodos: true as const }),
        ...(exchanges.length > 0 && { exchanges }),
      })
    } else {
      for (const item of answer) rows.push({ type: "item", id: item.id })
    }
  }
  const met = new Set<string>()
  for (const segment of segmentsOf(turns)) {
    const exchanges = exchangesOf(segment.flat(), met)
    for (const { peerId } of exchanges) met.add(peerId)
    const [opening] = segment
    const between = isOpenedBySession(opening!) ? segment : segment.slice(1)
    if (between.length < segment.length) {
      const user = opening![0]!
      if (isUserMessage(user)) rows.push({ type: "item", id: user.id, opensTurn: true })
      pushTurn([], opening!, between.length === 0 ? exchanges : [])
    }
    if (between.length === 0) continue
    for (const exchange of exchanges)
      rows.push({
        type: "exchange",
        ...exchange,
        ...(exchange.openingId !== undefined && { opensTurn: true as const }),
      })
    pushTurn(between.slice(0, -1), between.at(-1)!, [])
  }
  return rows
}

const isOpenedBySession = (turn: ReadonlyArray<TranscriptItem>) =>
  isUserMessage(turn[0]!) && sessionMessageOf(turn[0]!) !== null

// A turn and those other sessions opened after it, cut where the user has something to read or answer.
const segmentsOf = (turns: ReadonlyArray<ReadonlyArray<TranscriptItem>>) => {
  const segments: Array<Array<ReadonlyArray<TranscriptItem>>> = []
  for (const turn of turns) {
    const segment = segments.at(-1)
    if (segment === undefined || !isOpenedBySession(turn) || concernsTheUser(segment.at(-1)!))
      segments.push([turn])
    else segment.push(turn)
  }
  return segments
}

// None while the last turn is a `/compact`, which has no work row.
export const lastTurnRowId = (rows: ReadonlyArray<TranscriptRow>): string | undefined => {
  const opening = rows.findLastIndex((row) => row.type !== "work" && row.opensTurn === true)
  const row = rows[opening + 1]
  return row?.type === "work" ? row.id : undefined
}

const exchangesIn = (row: TranscriptRow): ReadonlyArray<SessionExchange> =>
  row.type === "exchange" ? [row] : row.type === "work" ? (row.exchanges ?? []) : []

export const exchangeHolding = (rows: ReadonlyArray<TranscriptRow>, itemId: string) =>
  rows.flatMap(exchangesIn).find((exchange) => exchange.itemIds.includes(itemId))

// A turn's work and answer are drawn in its work row. A sent message is also a tool call in the
// turn's work; the exchange that shows its text comes first.
export const rowHolding = (rows: ReadonlyArray<TranscriptRow>, itemId: string) => {
  const exchanged = rows.findIndex((row) =>
    exchangesIn(row).some((exchange) => exchange.itemIds.includes(itemId)),
  )
  if (exchanged !== -1) return exchanged
  return rows.findIndex(
    (row) =>
      row.id === itemId ||
      (row.type === "work" && (row.itemIds.includes(itemId) || row.answerIds.includes(itemId))),
  )
}

// The running turn's work row; a `/compact` turn has none, so an earlier turn's row is not it.
export const liveWorkRow = (rows: ReadonlyArray<TranscriptRow>) => {
  const last = rows.at(-1)
  return last?.type === "work" ? last : undefined
}

const runningTurnRows = (rows: ReadonlyArray<TranscriptRow>): ReadonlyArray<TranscriptRow> => {
  const work = liveWorkRow(rows)
  if (!work) return rows
  const index = rows.length - 1
  const { lastAnswerMessageId: _, ...rest } = work
  const drawn = new Set([...work.itemIds, ...work.answerIds])
  return [
    ...rows.slice(0, index),
    { ...rest, itemIds: work.turnIds.filter((id) => drawn.has(id)), answerIds: [] },
    ...rows.slice(index + 1),
  ]
}

export const shownRows = (rows: ReadonlyArray<TranscriptRow>, live: boolean) =>
  live
    ? runningTurnRows(rows)
    : rows.filter(
        (row) =>
          row.type !== "work" ||
          row.itemIds.length + row.answerIds.length > 0 ||
          row.exchanges !== undefined,
      )

// Only the first turn can be cut by paging and lack a message row.
export const lastTurnMessageId = (rows: ReadonlyArray<TranscriptRow>): string | undefined => {
  const row = rows.findLast(
    (candidate) => candidate.type !== "work" && candidate.opensTurn === true,
  )
  // An exchange's own id changes when an older page brings its first messages.
  return row?.type === "exchange" ? row.openingId : row?.id
}

export interface Step {
  readonly id: string
  readonly steer: MessageItem | null
  // Null for the calls made before the agent wrote anything.
  readonly sentence: MessageItem | null
  // A thought from a harness that marks it heads its own step, in place of a sentence.
  readonly thought: ThinkingItem | null
  readonly children: ReadonlyArray<TranscriptItem>
  readonly calls: ReadonlyArray<ToolCallItem>
  readonly failed: number
}

export type Outcome = "answered" | "stopped" | "failed" | "silent"

export interface TodoList {
  // The call the list is as of, which closing it names.
  readonly toolCallId: string
  readonly todos: ReadonlyArray<Todo>
  readonly closed: boolean
}

export interface TurnWork {
  readonly steps: ReadonlyArray<Step>
  readonly calls: number
  readonly toolCalls: ReadonlyArray<ToolCallItem>
  readonly failed: number
  // When the message that opened the turn came; the last one, when other sessions opened several.
  readonly startAt: number
  readonly endAt: number
  // Without the waits between turns drawn as one.
  readonly elapsed: number
  readonly outcome: Outcome
  readonly outline: TodoOutline | null
  // The agent's to-do list as the turn left it.
  readonly todoList: TodoList | null
}

export const turnWork = (
  id: string,
  work: ReadonlyArray<TranscriptItem>,
  turn: ReadonlyArray<TranscriptItem>,
): TurnWork => {
  const steps: Array<{
    id: string
    steer: MessageItem | null
    sentence: MessageItem | null
    thought: ThinkingItem | null
    children: TranscriptItem[]
  }> = []
  const versions: TodoVersion[] = []
  let todoCall: ToolCallItem | null = null
  // A step that has calls goes to the to-do they were made for, so the next call opens another.
  let listChanged = false
  for (const item of work) {
    const last = steps.at(-1)
    if (isTodoCall(item)) {
      if (item.todos === undefined) continue
      todoCall = item
      const introduces = last !== undefined && last.children.length === 0
      versions.push({ from: steps.length - (introduces ? 1 : 0), todos: item.todos })
      listChanged = !introduces
      continue
    }
    const thought =
      item.type === "thinking" && item.headsStep && isShownThinking(item) ? item : null
    const headless =
      last?.steer && !last.sentence && !last.thought && last.children.length === 0 ? last : null
    if (item.type === "message" && isSteer(item))
      steps.push({ id: item.id, steer: item, sentence: null, thought: null, children: [] })
    else if (isAssistantText(item) && headless) headless.sentence = item
    else if (isAssistantText(item))
      steps.push({ id: item.id, steer: null, sentence: item, thought: null, children: [] })
    else if (thought && headless) headless.thought = thought
    else if (thought)
      steps.push({ id: item.id, steer: null, sentence: null, thought, children: [] })
    else if ((item.type !== "thinking" || isShownThinking(item)) && item.type !== "usage") {
      if (steps.length === 0 || (listChanged && last!.children.length > 0))
        steps.push({
          id: steps.length === 0 ? `${id}:start` : `${item.id}:start`,
          steer: null,
          sentence: null,
          thought: null,
          children: [],
        })
      steps.at(-1)!.children.push(item)
      listChanged = false
    }
  }
  if (todoCall?.latestTodos) versions.push({ from: steps.length, todos: todoCall.latestTodos })
  const todoList = todoCall && {
    toolCallId: todoCall.toolCallId,
    todos: todoCall.latestTodos ?? todoCall.todos ?? [],
    closed: todoCall.todosClosed === true,
  }
  const built: Step[] = steps.map((step) => {
    const calls = step.children.filter((c): c is ToolCallItem => c.type === "tool_call")
    return { ...step, calls, failed: calls.filter((c) => c.status === "error").length }
  })
  const calls = built.flatMap((step) => step.calls)
  const workIds = new Set(work.map((item) => item.id))
  const after = turn.filter((item) => !workIds.has(item.id))
  const outcome: Outcome = after.some((item) => isAssistantText(item) && item.text !== "")
    ? "answered"
    : turn.some((item) => item.type === "interruption")
      ? "stopped"
      : turn.some((item) => item.type === "error")
        ? "failed"
        : "silent"
  const openings = turn.flatMap((item, index) =>
    index === 0 || isUserMessage(item) ? [index] : [],
  )
  const spans = openings.map((from, index) => {
    const ats = turn.slice(from, openings[index + 1]).map((item) => item.at)
    return { startAt: ats[0]!, endAt: Math.max(...ats) }
  })
  return {
    steps: built,
    calls: calls.length,
    toolCalls: calls,
    failed: built.reduce((sum, step) => sum + step.failed, 0),
    startAt: spans.at(-1)?.startAt ?? 0,
    endAt: Math.max(0, ...turn.map((item) => item.at)),
    elapsed: spans.reduce((sum, span) => sum + span.endAt - span.startAt, 0),
    outcome,
    outline: todoOutline(built, versions),
    todoList,
  }
}

const THINKING_TITLE = /^\s*(?:\*\*([^*\n]+)\*\*|#+[ \t]+([^\n]+?))[ \t\r]*(?:\n|$)/

const withoutMarks = (text: string) =>
  text
    .replace(/^#+\s*|\*\*|`/gm, "")
    .replace(/\s+/g, " ")
    .trim()

const titleOf = (text: string) => {
  const match = THINKING_TITLE.exec(text)
  const title = withoutMarks(match?.[1] ?? match?.[2] ?? "")
  return title === "" ? null : { title, length: match![0].length }
}

// Two letters or digits before the stop, so "e.g." and "Hmm..." do not end the sentence.
const SENTENCE = /^.*?(?:[\p{L}\p{N}]{2}[.!?…](?=\s|$)|[。！？])/u

const firstSentence = (text: string) => {
  const firstLine = (
    text
      .replace(/^#+\s*|\*\*|`/gm, "")
      .split("\n")
      .find((line) => line.trim() !== "") ?? ""
  ).replace(/^\s*(?:\d+[.)]|[-*+])\s+/, "")
  return (firstLine.match(SENTENCE)?.[0] ?? firstLine).replace(/\s+/g, " ").trim()
}

// Without a title, the first sentence; the heading or the row cuts it to one line.
export const thinkingTitle = (text: string) =>
  titleOf(text)?.title ?? (firstSentence(text) || "Thought")

// The text under the title a step's heading already shows.
export const thinkingBody = (text: string) => {
  const title = titleOf(text)
  return title ? text.slice(title.length).trim() : text
}

export const thoughtKey = (itemId: string) => `${itemId}:thought`

export const stepOpenByDefault = (work: TurnWork, index: number, live: boolean) =>
  live && index === work.steps.length - 1

export const SHOWN_STEPS_WHILE_LIVE = 3
export const SHOWN_CALLS_WHILE_LIVE = 8

export const earlierSteps = (work: TurnWork, live: boolean): ReadonlyArray<Step> =>
  live ? beforeLastSteps(work.steps) : []

export const beforeLastSteps = (steps: ReadonlyArray<Step>): ReadonlyArray<Step> =>
  steps.slice(0, Math.max(0, steps.length - SHOWN_STEPS_WHILE_LIVE))

export const earlierStepsKey = (rowId: string) => `${rowId}:earlier`
export const beforeTodosKey = (rowId: string) => `${rowId}:before-todos`
export const afterTodosKey = (rowId: string) => `${rowId}:after-todos:earlier`
export const todoKey = (rowId: string, firstTodoId: string) => `${rowId}:todo:${firstTodoId}`
export const earlierTodosKey = (rowId: string) => `${rowId}:todos-earlier`
export const moreTodosKey = (rowId: string) => `${rowId}:todos-more`

// The folds to open for a step's message to be drawn, the turn's own included.
export const foldsAround = (rowId: string, { outline }: TurnWork, itemId: string): string[] => {
  if (outline === null) return [rowId, earlierStepsKey(rowId)]
  const holds = (steps: ReadonlyArray<Step>) =>
    steps.some((step) => step.sentence?.id === itemId || step.steer?.id === itemId)
  if (holds(outline.before)) return [rowId, beforeTodosKey(rowId)]
  const group = outline.groups.find(({ steps }) => holds(steps))
  if (group === undefined) return [rowId, afterTodosKey(rowId)]
  const key = todoKey(rowId, group.todos[0]!.id)
  return [rowId, earlierTodosKey(rowId), moreTodosKey(rowId), key, earlierStepsKey(key)]
}

// Shown even when their step is folded or hidden.
export const drawingsOf = (steps: ReadonlyArray<Step>) =>
  steps.flatMap((step) => step.children.filter(isDrawing))

export const withoutDrawings = (step: Step): Step => ({
  ...step,
  children: step.children.filter((item) => !isDrawing(item)),
})

export const pinnedCalls = (step: Step) => step.calls.filter((call) => call.kind === "agent")

const LIVE_PHRASES: Record<ToolKind, (count: number) => string> = {
  command: (n) => (n === 1 ? "running a command" : `running ${n} commands`),
  read: (n) => `reading ${n} ${n === 1 ? "file" : "files"}`,
  edit: (n) => `editing ${n} ${n === 1 ? "file" : "files"}`,
  search: (n) => (n === 1 ? "searching" : `searching ${n} times`),
  skill: (n) => (n === 1 ? "using a skill" : `using ${n} skills`),
  agent: (n) => (n === 1 ? "running an agent" : `running ${n} agents`),
  todo: (n) => (n === 1 ? "updating the to-dos" : `updating the to-dos ${n} times`),
  other: (n) => (n === 1 ? "using a tool" : `using ${n} tools`),
}

const PHRASES: Record<ToolKind, (count: number) => string> = {
  command: (n) => (n === 1 ? "ran a command" : `ran ${n} commands`),
  read: (n) => `read ${n} ${n === 1 ? "file" : "files"}`,
  edit: (n) => `edited ${n} ${n === 1 ? "file" : "files"}`,
  search: (n) => (n === 1 ? "searched" : `searched ${n} times`),
  skill: (n) => (n === 1 ? "used a skill" : `used ${n} skills`),
  agent: (n) => (n === 1 ? "ran an agent" : `ran ${n} agents`),
  todo: (n) => (n === 1 ? "updated the to-dos" : `updated the to-dos ${n} times`),
  other: (n) => (n === 1 ? "used a tool" : `used ${n} tools`),
}

// "Ran 4 commands", "used the browser", "read 1 file": one phrase per kind or per plugin's summary, in the order they first appear.
export const callPhrases = <Call extends { readonly kind: ToolKind }>(
  calls: ReadonlyArray<Call>,
  live = false,
  summaryOf: (call: Call) => { readonly running: string; readonly done: string } | null = () =>
    null,
): string[] => {
  const kinds = new Map<ToolKind, number>()
  const phrases = new Map<string, () => string>()
  for (const call of calls) {
    const summary = summaryOf(call)
    if (summary !== null) {
      const phrase = live ? summary.running : summary.done
      phrases.set(`summary:${phrase}`, () => phrase)
      continue
    }
    const { kind } = call
    kinds.set(kind, (kinds.get(kind) ?? 0) + 1)
    phrases.set(kind, () => (live ? LIVE_PHRASES : PHRASES)[kind](kinds.get(kind)!))
  }
  return [...phrases.values()].map((phraseOf, index) => {
    const phrase = phraseOf()
    return index === 0 ? phrase[0]!.toUpperCase() + phrase.slice(1) : phrase
  })
}

export const turnVerb = (outcome: Outcome, live: boolean) =>
  live
    ? "Working for"
    : outcome === "stopped"
      ? "Stopped after"
      : outcome === "failed"
        ? "Failed after"
        : "Worked for"

export const turnOpenByDefault = (work: TurnWork, live: boolean) =>
  live || work.outcome !== "answered"

export const duration = (ms: number) => {
  const seconds = Math.max(0, Math.round(ms / 1000))
  return seconds >= 60 ? `${Math.floor(seconds / 60)}m ${seconds % 60}s` : `${seconds}s`
}
