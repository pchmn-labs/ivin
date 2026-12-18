import type { ToolKind, TranscriptItem } from "@ivin/contracts/transcript"
import { expect, test } from "vitest"
import {
  callPhrases,
  duration,
  lastTurnMessageId,
  lastTurnRowId,
  pinnedCalls,
  shownRows,
  earlierSteps,
  stepOpenByDefault,
  thinkingBody,
  thinkingTitle,
  transcriptRows,
  turnWork,
} from "./turns.ts"

let position = 0
const base = (id: string) => ({ id, sessionId: "s1", position: position++, at: position * 1000 })
const user = (id: string): TranscriptItem => ({
  ...base(id),
  type: "message",
  role: "user",
  text: id,
  images: [],
  steer: false,
})
const text = (id: string): TranscriptItem => ({
  ...base(id),
  type: "message",
  role: "assistant",
  text: id,
  images: [],
  steer: false,
})
const call = (
  id: string,
  kind: ToolKind = "command",
  status: "running" | "done" | "error" = "done",
): TranscriptItem => ({
  ...base(id),
  type: "tool_call",
  toolCallId: id,
  name: id,
  kind,
  input: {},
  status,
  output: null,
})
const usage = (id: string): TranscriptItem => ({
  ...base(id),
  type: "usage",
  inputTokens: 1,
  outputTokens: 1,
  costUsd: null,
})

test("a turn's work up to its last tool call is one row, and its answer rides in the same row", () => {
  const rows = transcriptRows([
    user("u1"),
    text("t1"),
    call("c1"),
    text("t2"),
    call("c2"),
    text("answer"),
    usage("usage"),
    user("u2"),
  ])

  expect(rows).toEqual([
    { type: "item", id: "u1", opensTurn: true },
    {
      type: "work",
      id: "work:u1",
      itemIds: ["t1", "c1", "t2", "c2"],
      turnIds: ["u1", "t1", "c1", "t2", "c2", "answer", "usage"],
      answerIds: ["answer"],
      lastAnswerMessageId: "answer",
    },
    { type: "item", id: "u2", opensTurn: true },
    { type: "work", id: "work:u2", itemIds: [], turnIds: ["u2"], answerIds: [] },
  ])
})

test("while the last turn runs, its text after the last tool call heads a step, not the answer", () => {
  const rows = shownRows(
    transcriptRows([
      user("u1"),
      call("c0"),
      text("a1"),
      user("u2"),
      text("t1"),
      call("c1"),
      text("t2"),
    ]),
    true,
  )

  expect(rows).toEqual([
    { type: "item", id: "u1", opensTurn: true },
    {
      type: "work",
      id: "work:u1",
      itemIds: ["c0"],
      turnIds: ["u1", "c0", "a1"],
      answerIds: ["a1"],
      lastAnswerMessageId: "a1",
    },
    { type: "item", id: "u2", opensTurn: true },
    {
      type: "work",
      id: "work:u2",
      itemIds: ["t1", "c1", "t2"],
      turnIds: ["u2", "t1", "c1", "t2"],
      answerIds: [],
    },
  ])
})

test("a running turn with no tool call yet has its text in its work row", () => {
  expect(shownRows(transcriptRows([user("u1"), text("t1")]), true)).toEqual([
    { type: "item", id: "u1", opensTurn: true },
    { type: "work", id: "work:u1", itemIds: ["t1"], turnIds: ["u1", "t1"], answerIds: [] },
  ])
})

const compaction = (id: string): TranscriptItem => ({
  ...base(id),
  type: "compaction",
  status: "running",
  auto: false,
  beforeTokens: null,
  afterTokens: null,
  reason: null,
})
const compact = (id: string): TranscriptItem =>
  ({ ...user(id), text: "/compact " }) as TranscriptItem

test("a `/compact` turn shows its compaction line and no work row, even before the compaction starts", () => {
  const before = transcriptRows([user("u0"), text("a0"), compact("u1")])
  const rows = transcriptRows([user("u0"), text("a0"), compact("u1"), compaction("k1")])

  expect(shownRows(before, true)).toEqual([
    { type: "item", id: "u0", opensTurn: true },
    {
      type: "work",
      id: "work:u0",
      itemIds: [],
      turnIds: ["u0", "a0"],
      answerIds: ["a0"],
      lastAnswerMessageId: "a0",
    },
    { type: "item", id: "u1", opensTurn: true },
  ])
  expect(shownRows(rows, true).slice(2)).toEqual([
    { type: "item", id: "u1", opensTurn: true },
    { type: "item", id: "k1" },
  ])
  expect(lastTurnMessageId(rows)).toBe("u1")
})

test("a turn the agent compacts on its own keeps its work row", () => {
  expect(shownRows(transcriptRows([user("u1"), compaction("k1"), text("a1")]), true)).toEqual([
    { type: "item", id: "u1", opensTurn: true },
    {
      type: "work",
      id: "work:u1",
      itemIds: ["k1", "a1"],
      turnIds: ["u1", "k1", "a1"],
      answerIds: [],
    },
  ])
})

test("a transcript with no work row is left as it is while running", () => {
  const rows = transcriptRows([text("a1")])
  expect(shownRows(rows, true)).toBe(rows)
})

test("a task stopped after the answer keeps the message actions on the answer", () => {
  const stop: TranscriptItem = {
    ...base("stop"),
    type: "task_stop",
    taskId: "t1",
    description: "Start the dev server",
  }

  expect(transcriptRows([user("u1"), call("c1"), text("answer"), stop])[1]).toMatchObject({
    answerIds: ["answer", "stop"],
    lastAnswerMessageId: "answer",
  })
})

test("a turn with no tool call keeps its answer in its work row once the next turn starts", () => {
  const rows = transcriptRows([user("u1"), text("hi"), user("u2")])

  expect(rows.map((row) => row.id)).toEqual(["u1", "work:u1", "u2", "work:u2"])
  expect(rows[1]).toMatchObject({ answerIds: ["hi"] })
  expect(shownRows(rows, false).map((row) => row.id)).toEqual(["u1", "work:u1", "u2"])
})

test("items before the first user message are a turn cut by paging", () => {
  expect(transcriptRows([call("c1"), text("answer")])).toEqual([
    {
      type: "work",
      id: "work:c1",
      itemIds: ["c1"],
      turnIds: ["c1", "answer"],
      answerIds: ["answer"],
      lastAnswerMessageId: "answer",
    },
  ])
})

test("each sentence starts a step, and calls before any sentence form a first step", () => {
  const items = [user("u"), call("c0"), text("t1"), call("c1", "read", "error"), call("c2")]
  const work = turnWork("w", items.slice(1), items)

  expect(work.steps.map((step) => [step.id, step.sentence?.id ?? null, step.failed])).toEqual([
    ["w:start", null, 0],
    ["t1", "t1", 1],
  ])
  expect(work).toMatchObject({ calls: 3, failed: 1, outcome: "silent" })
})

const thinking = (id: string, thought = id, headsStep = true): TranscriptItem => ({
  ...base(id),
  type: "thinking",
  text: thought,
  ...(headsStep ? { headsStep } : {}),
})

test("a thought marked to head a step heads its own, and thinking without text is left out", () => {
  const items = [
    user("u"),
    call("c0"),
    thinking("k1", "**Reading the rules**\n\nFirst the turns"),
    call("c1"),
    thinking("k2", "plain thought"),
    usage("x"),
    steer("s1"),
    thinking("k3", "**Still stream"),
    call("c2"),
    thinking("empty", "\n "),
  ]
  const work = turnWork("w", items.slice(1), items)

  expect(
    work.steps.map((step) => [step.id, step.thought?.id ?? null, step.children.map((c) => c.id)]),
  ).toEqual([
    ["w:start", null, ["c0"]],
    ["k1", "k1", ["c1"]],
    ["k2", "k2", []],
    ["s1", "k3", ["c2"]],
  ])
  expect(work.calls).toBe(3)
  expect(turnWork("w", [thinking("e", ""), usage("x")], []).steps).toEqual([])
})

test("an unmarked thought is a row among its step's calls, and never heads a step", () => {
  const items = [
    user("u"),
    thinking("k0", "Before anything", false),
    call("c0"),
    text("t1"),
    thinking("k1", "Checking the rules", false),
    call("c1"),
    steer("s1"),
    thinking("k2", "After the steer", false),
    thinking("empty", "", false),
  ]
  const work = turnWork("w", items.slice(1), items)

  expect(
    work.steps.map((step) => [step.id, step.thought?.id ?? null, step.children.map((c) => c.id)]),
  ).toEqual([
    ["w:start", null, ["k0", "c0"]],
    ["t1", null, ["k1", "c1"]],
    ["s1", null, ["k2"]],
  ])
  expect(work.calls).toBe(2)
})

test("a thought's heading is the title its text opens on, or else its first sentence", () => {
  expect(thinkingTitle("\n**Reading the `turns` rules**\n\nThen more\n\n**Next**")).toBe(
    "Reading the turns rules",
  )
  expect(thinkingTitle("## Plan\n## Steps")).toBe("Plan")
  expect(thinkingTitle("**Title**\r\n\r\nbody")).toBe("Title")
  expect(thinkingTitle("**Streaming title")).toBe("Streaming title")
  expect(thinkingTitle("I read **the** `turns`\nrules first")).toBe("I read the turns")
  expect(thinkingTitle("**Bold** opening, then the sentence")).toBe(
    "Bold opening, then the sentence",
  )
  expect(thinkingTitle("I'm checking 17 × 23. It gives 391, so it's composite.")).toBe(
    "I'm checking 17 × 23.",
  )
  expect(thinkingTitle("The test waits 6.5s for the toast")).toBe(
    "The test waits 6.5s for the toast",
  )
  expect(thinkingTitle("1. Read the file\n2. Fix it")).toBe("Read the file")
  expect(thinkingTitle("I'll use e.g. the API. More")).toBe("I'll use e.g. the API.")
  expect(thinkingTitle("Hmm... let me think. Then")).toBe("Hmm... let me think.")
  expect(thinkingTitle("这是第一句。第二句。")).toBe("这是第一句。")
  expect(thinkingTitle("** **\n\nbody")).toBe("body")
  expect(thinkingTitle("**")).toBe("Thought")
})

test("a thought's body is its text without the title its heading shows", () => {
  expect(thinkingBody("**Reading**\r\n\nFirst the turns")).toBe("First the turns")
  expect(thinkingBody("## Plan")).toBe("")
  expect(thinkingBody("**Bold** opening")).toBe("**Bold** opening")
  expect(thinkingBody("** **\n\nbody")).toBe("** **\n\nbody")
})

test("a turn's work reaches its last thinking with text, so the answer after it stays the answer", () => {
  const rows = transcriptRows([
    user("u1"),
    thinking("k1"),
    call("c1"),
    thinking("k2"),
    text("a1"),
    thinking("empty", ""),
  ])

  expect(rows[1]).toMatchObject({ itemIds: ["k1", "c1", "k2"], answerIds: ["a1", "empty"] })
})

test("the turn is timed from its first item to its last", () => {
  const items = [user("u"), call("c"), text("a"), usage("x")]
  const work = turnWork("w", items.slice(1, 2), items)

  expect(work.endAt - work.startAt).toBe(3000)
  expect(work.outcome).toBe("answered")
})

test("a turn without an answer is stopped when interrupted and failed on an error", () => {
  const interrupted: TranscriptItem = { ...base("i"), type: "interruption" }
  const error: TranscriptItem = { ...base("e"), type: "error", message: "boom" }

  expect(turnWork("w", [call("c")], [user("u"), call("c"), interrupted]).outcome).toBe("stopped")
  expect(turnWork("w", [call("c")], [user("u"), call("c"), error]).outcome).toBe("failed")
})

test("while the turn runs only its last step is open; once it ends every step is folded", () => {
  const work = turnWork("w", [text("t1"), call("c1"), text("t2"), call("c2")], [])

  expect(work.steps.map((_, index) => stepOpenByDefault(work, index, true))).toEqual([false, true])
  expect(work.steps.map((_, index) => stepOpenByDefault(work, index, false))).toEqual([
    false,
    false,
  ])
})

test("while the turn runs, the steps before its last 3 are earlier steps; once it ends, none are", () => {
  const work = turnWork(
    "w",
    ["t1", "t2", "t3", "t4", "t5"].flatMap((id) => [text(id), call(`c${id}`)]),
    [],
  )

  expect(earlierSteps(work, true).map((step) => step.id)).toEqual(["t1", "t2"])
  expect(earlierSteps(work, false)).toEqual([])
  expect(earlierSteps({ ...work, steps: work.steps.slice(2) }, true)).toEqual([])
})

test("a folded step keeps its subagent calls, not its failed calls", () => {
  const [step] = turnWork(
    "w",
    [call("a"), call("b", "agent"), call("c", "read", "error")],
    [],
  ).steps

  expect(pinnedCalls(step!).map((c) => c.id)).toEqual(["b"])
})

test("a step's calls read as one phrase per kind, in the order they first appear", () => {
  const kinds: ToolKind[] = ["command", "read", "command", "command", "search", "other", "command"]

  expect(callPhrases(kinds.map((kind) => ({ kind })))).toEqual([
    "Ran 4 commands",
    "read 1 file",
    "searched",
    "used a tool",
  ])
  expect(
    callPhrases(
      kinds.slice(0, 3).map((kind) => ({ kind })),
      true,
    ),
  ).toEqual(["Running 2 commands", "reading 1 file"])
  expect(callPhrases([{ kind: "agent" }, { kind: "edit" }, { kind: "edit" }])).toEqual([
    "Ran an agent",
    "edited 2 files",
  ])
})

test("a duration reads in seconds, then minutes and seconds", () => {
  expect([duration(12_400), duration(102_000)]).toEqual(["12s", "1m 42s"])
})

test("the last turn's message is the user message that opens it", () => {
  expect(lastTurnMessageId(transcriptRows([user("u1"), text("a1"), user("u2")]))).toBe("u2")
  expect(lastTurnMessageId(transcriptRows([user("u1"), call("c1"), text("a1")]))).toBe("u1")
})

test("a last turn cut by paging has no message", () => {
  expect(lastTurnMessageId(transcriptRows([text("t1"), call("c1"), text("a1")]))).toBeUndefined()
  expect(lastTurnMessageId(transcriptRows([text("a1")]))).toBeUndefined()
})

const steer = (id: string): TranscriptItem => ({ ...user(id), steer: true }) as TranscriptItem

test("a steer stays in the running turn's work, and only a message that starts a turn opens a new one", () => {
  const rows = transcriptRows([
    user("u1"),
    call("c1"),
    steer("s1"),
    steer("s2"),
    text("answer"),
    user("u2"),
  ])

  expect(rows).toEqual([
    { type: "item", id: "u1", opensTurn: true },
    {
      type: "work",
      id: "work:u1",
      itemIds: ["c1", "s1", "s2"],
      turnIds: ["u1", "c1", "s1", "s2", "answer"],
      answerIds: ["answer"],
      lastAnswerMessageId: "answer",
    },
    { type: "item", id: "u2", opensTurn: true },
    { type: "work", id: "work:u2", itemIds: [], turnIds: ["u2"], answerIds: [] },
  ])
  expect(lastTurnMessageId(rows.slice(0, 2))).toBe("u1")
})

test("a steer opens a step, and the sentence the agent writes next heads that step", () => {
  const items = [user("u"), call("c0"), steer("s1"), text("t1"), call("c1"), steer("s2")]
  const work = turnWork("w", items.slice(1), items)

  expect(
    work.steps.map((step) => [step.id, step.steer?.id ?? null, step.sentence?.id ?? null]),
  ).toEqual([
    ["w:start", null, null],
    ["s1", "s1", "t1"],
    ["s2", "s2", null],
  ])
  expect(work.calls).toBe(2)
})

test("a turn whose steers come after its last call still times every item", () => {
  const items = [user("u"), call("c"), steer("s"), text("a")]
  const work = turnWork("w", items.slice(1, 3), items)

  expect(work.endAt - work.startAt).toBe(3000)
  expect(work.outcome).toBe("answered")
})

const question = (id: string, toolCallId: string): TranscriptItem => ({
  ...base(id),
  type: "question",
  requestId: id,
  toolCallId,
  questions: [],
  status: "answered",
  answers: [],
})

test("the agent's questions replace the tool call that asked them, in the turn's answer", () => {
  const items = [user("u"), text("t1"), call("ask", "other"), question("q", "ask"), text("t2")]

  const rows = transcriptRows(items)

  expect(rows.map((row) => row.id)).toEqual(["u", "work:u"])
  expect(rows[1]).toMatchObject({ answerIds: ["t1", "q", "t2"] })
})

test("questions asked before the turn's last tool call stay in its work, as a step's child", () => {
  const items = [user("u"), text("t1"), call("ask", "other"), question("q", "ask"), call("c1")]
  const rows = transcriptRows(items)
  const work = rows.at(-1)
  const ids = work?.type === "work" ? work.itemIds : []

  expect(ids).toEqual(["t1", "q", "c1"])
  expect(
    turnWork(
      "w",
      items.filter((item) => ids.includes(item.id)),
      items,
    ).steps[0]!.children.map((child) => child.id),
  ).toEqual(["q", "c1"])
})

test("a task and a subagent's steps are no part of the turns", () => {
  const items: TranscriptItem[] = [
    user("u1"),
    call("c1", "agent"),
    {
      ...base("task"),
      type: "task",
      taskId: "k1",
      toolCallId: "c1",
      kind: "agent",
      description: "Review",
      status: "running",
      summary: null,
      output: null,
    },
    { ...(call("step", "command") as object), parentToolCallId: "c1" } as TranscriptItem,
    { ...(text("step-text") as object), parentToolCallId: "c1" } as TranscriptItem,
    text("answer"),
  ]

  const shown = new Set(
    transcriptRows(items).flatMap((row) => (row.type === "work" ? row.turnIds : [row.id])),
  )

  expect(shown).toEqual(new Set(["u1", "c1", "answer"]))
})

test("the last turn's row is the work row of the last user message, and none while that turn is a `/compact`", () => {
  expect(lastTurnRowId(transcriptRows([user("u1"), call("c1"), text("a1")]))).toBe("work:u1")
  expect(lastTurnRowId(transcriptRows([user("u1"), call("c1"), text("a1"), user("u2")]))).toBe(
    "work:u2",
  )
  expect(lastTurnRowId(transcriptRows([call("c0"), text("a0")]))).toBe("work:c0")
  expect(lastTurnRowId(transcriptRows([user("u0"), call("c0"), compact("u1")]))).toBeUndefined()
})
