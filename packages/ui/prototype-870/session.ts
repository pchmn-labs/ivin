// PROTOTYPE for #870, throwaway. The session each case shows, on the tests' fake server.
import type { TranscriptItem } from "@ivin/contracts/transcript"
import { defaultSettings } from "@ivin/contracts/setting"
import { DateTime } from "effect"
import { makeFakeServer } from "../src/core/fake-server-client.ts"
import { makeTestSession } from "../src/core/test-session.ts"
import { type Entry, STOPS_AT, entriesOf } from "./steps.ts"
import { doneOf } from "./todos.ts"
import type { Case } from "./variants.ts"

type Body = TranscriptItem extends infer Item
  ? Item extends TranscriptItem
    ? Omit<Item, "id" | "sessionId" | "position" | "at"> & { readonly id?: string }
    : never
  : never

const text = (role: "user" | "assistant", content: string, parentToolCallId?: string): Body => ({
  type: "message",
  role,
  text: content,
  images: [],
  steer: false,
  ...(parentToolCallId === undefined ? {} : { parentToolCallId }),
})
let calls = 0
const call = (
  name: string,
  kind: "read" | "search" | "command" | "edit",
  input: object,
  extra: object = {},
): Body => ({
  type: "tool_call",
  toolCallId: `call-${++calls}`,
  name,
  kind,
  input,
  status: "done",
  output: "",
  ...extra,
})

const usage: Body = { type: "usage", inputTokens: 84_000, outputTokens: 2_100, costUsd: 0.42 }

const REVIEW = "Review the order list change"
const task = { taskId: "k1", kind: "agent", description: REVIEW, itemId: "i4", toolCallId: "call-review", at: Date.now() - 48_000 } as const
const subagent: Body[] = [
  text("user", "Review the order list change before I open the pull request."),
  text("assistant", "A subagent is reviewing the change."),
  { ...call("Agent", "command", { description: REVIEW }), kind: "agent", toolCallId: task.toolCallId } as Body,
  usage,
  {
    type: "task",
    taskId: task.taskId,
    toolCallId: task.toolCallId,
    kind: "agent",
    description: REVIEW,
    prompt: "Review the change to src/orders/list.tsx. Report bugs only.",
    status: "running",
    summary: null,
    output: null,
  },
  text("assistant", "I'll read the change first.", task.toolCallId),
  { ...call("Read", "read", { file_path: "/dev/shop/src/orders/list.tsx" }), parentToolCallId: task.toolCallId } as Body,
  text("assistant", "The default covers the list. Next, the callers that pass `null`.", task.toolCallId),
]

const ASKED = text("user", "The order list crashes when the first page is empty. Fix it and add a test.")
const ANSWER = "The list no longer crashes on an empty first page, and a test covers it."

// The sentence's id lets a variant find the step.
const stepItems = (entry: Entry, state: "done" | "running"): Body[] => [
  { ...text("assistant", entry.says), id: entry.id } as Body,
  ...entry.calls.map((made, i) => ({
    ...call(made.name, made.kind, made.input, made.extra),
    id: `${entry.id}-${i}`,
    toolCallId: `call-${entry.id}-${i}`,
    ...(i === entry.calls.length - 1 && state === "running" ? { status: "running", output: null } : {}),
  }) as Body),
]

const itemsOf = (shown: Case): Body[] => {
  if (shown === "subagent") return subagent
  const entries = entriesOf(shown)
  const stop = entries.findIndex((entry) => entry.id === (STOPS_AT[shown] ?? `todo-${doneOf(shown)}`))
  const before = entries.slice(0, stop).flatMap((entry) => stepItems(entry, "done"))
  if (shown === "ended")
    return [ASKED, ...before, text("assistant", `${ANSWER} I have not run the type checker or updated the changelog.`), usage]
  const current = stepItems(entries[stop]!, "running")
  if (shown !== "approval") return [ASKED, ...before, ...current, usage]
  const asking = current.at(-1) as Extract<Body, { type: "tool_call" }>
  return [
    ASKED,
    ...before,
    ...current,
    { type: "approval", requestId: "r1", toolCallId: asking.toolCallId, name: asking.name, input: asking.input, decision: null } as Body,
    usage,
  ]
}

export const serverFor = (shown: Case, theme: "light" | "dark") => {
  const project = "/dev/shop"
  const now = DateTime.makeUnsafe(Date.now())
  const server = makeFakeServer({ project: { path: project, name: "shop", lastOpenedAt: now } })
  const status =
    shown === "ended" ? "idle" : shown === "approval" ? "waiting" : shown === "subagent" ? "in_background" : "working"
  server.sessions.set(
    "s1",
    makeTestSession({
      id: "s1",
      title: "Fix the empty order list",
      projectPath: project,
      status,
      statusChangedAt: now,
      lastActivityAt: now,
      waitingFor: shown === "approval" ? "approval" : null,
      backgroundTasks: shown === "subagent" ? [task] : [],
    }),
  )
  server.sessions.set(
    "s2",
    makeTestSession({ id: "s2", title: "Add a filter to the billing page", projectPath: project, lastActivityAt: now }),
  )
  const items = itemsOf(shown)
  server.seedItems(
    "s1",
    items.map((item, i) => ({ id: `i${i}`, ...item, sessionId: "s1", position: i, at: Date.now() - (items.length - i) * 9_000 }) as TranscriptItem),
  )
  server.openTab("s2")
  server.openTab("s1")
  server.setUserSettings({
    settings: { ...defaultSettings, window: { ...defaultSettings.window, colorScheme: theme } },
    problem: null,
  })
  return server
}

const STEP_MS = 1500

// Plays the turn of the live case: work before the list, each to-do in turn, work after them, the answer, the end.
export const playTurn = (server: ReturnType<typeof serverFor>, onDone: (done: number) => void, onEnd: () => void) => {
  const entries = entriesOf("live")
  let position = 1_000
  const push = (items: Body[]) => {
    for (const item of items)
      server.pushItem({ ...item, sessionId: "s1", position: position++, at: Date.now() } as TranscriptItem)
  }
  let index = 0
  const timer = setInterval(() => {
    push([stepItems(entries[index]!, "done").at(-1)!])
    index += 1
    const next = entries[index]
    if (next !== undefined) {
      if (next.todo !== entries[index - 1]!.todo) onDone(next.todo)
      return push(stepItems(next, "running"))
    }
    clearInterval(timer)
    push([{ ...text("assistant", `${ANSWER} The types check, and the changelog has a line for it.`), id: "answer" } as Body])
    setTimeout(() => {
      server.setStatus("s1", "idle")
      onEnd()
    }, 900)
  }, STEP_MS)
}
