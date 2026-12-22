import type { TranscriptEvent, TranscriptItem } from "@ivin/contracts/transcript"
import type { TodoChange } from "@ivin/harness"
import { expect, test } from "vitest"
import { replay, type HarnessTools } from "./derive-items.ts"
import { applyTodoChange } from "./todo-list.ts"

type Body = Record<string, unknown> & { type: TranscriptEvent["type"] }

// The input of a call is the change it makes.
const tools: HarnessTools = {
  toolKind: () => "todo",
  todoChange: (call) => call.input as TodoChange | null,
}
let calls = 0
const call = (change: TodoChange | null, parentToolCallId?: string, toolCallId = `t${++calls}`) => {
  const under = parentToolCallId === undefined ? {} : { parentToolCallId }
  return [
    { type: "tool_call", toolCallId, name: "todo", input: change, ...under },
    { type: "tool_result", toolCallId, output: "", isError: false, ...under },
  ] satisfies Body[]
}
const user: Body = { type: "user_message", text: "go" }
const add = (id: string, parent?: string) => call({ type: "add", id, text: `To-do ${id}` }, parent)
const complete = (id: string, parent?: string) =>
  call({ type: "update", id, status: "completed" }, parent)

const derive = (...bodies: Body[]) =>
  replay(
    bodies.map(
      (body, index) =>
        ({
          id: `e${index + 1}`,
          sessionId: "s1",
          sequence: index + 1,
          at: { epochMilliseconds: index },
          ...body,
        }) as unknown as TranscriptEvent,
    ),
    tools,
  ).items
const listOf = (items: readonly TranscriptItem[], parent?: string) => {
  const list = items.findLast(
    (item) => item.type === "tool_call" && item.todos && item.parentToolCallId === parent,
  )
  return list?.type === "tool_call" ? list : undefined
}
const shown = (items: readonly TranscriptItem[], parent?: string) =>
  listOf(items, parent)?.todos?.map((todo) => `${todo.id} ${todo.status}`)

test("each call that changes the list holds the whole list after it", () => {
  const items = derive(user, ...add("1"), ...add("2"), ...complete("1"))

  expect(items.flatMap((item) => (item.type === "tool_call" ? [item.todos?.length] : []))).toEqual([
    1, 2, 2,
  ])
  expect(shown(items)).toEqual(["1 completed", "2 pending"])
})

test("a call that failed changes nothing", () => {
  const [failed, result] = add("2")
  const items = derive(user, ...add("1"), failed!, { ...result!, isError: true })

  expect(shown(items)).toEqual(["1 pending"])
})

test("results that come out of order leave the whole list on the agent's last call", () => {
  const [first, second] = [add("1"), add("2")]
  const items = derive(user, first[0]!, second[0]!, second[1]!, first[1]!)

  expect(shown(items)).toEqual(["2 pending", "1 pending"])
})

test("a whole list whose result comes late does not replace a newer one", () => {
  const list = (status: "pending" | "completed"): TodoChange => ({
    type: "list",
    todos: [{ text: "One", status }],
  })
  const [older, newer] = [call(list("pending")), call(list("completed"))]
  const items = derive(user, older[0]!, newer[0]!, newer[1]!, older[1]!)

  expect(listOf(items)?.todos?.[0]?.status).toBe("completed")
})

test("a to-do belongs to the agent that created it, whichever agent updates it", () => {
  const items = derive(user, ...add("1"), ...add("2", "agent"), ...complete("1", "agent"))

  // The call keeps the list its steps were made with.
  expect(shown(items)).toEqual(["1 pending"])
  expect(listOf(items)?.latestTodos?.map((todo) => todo.status)).toEqual(["completed"])
  expect(shown(items, "agent")).toEqual(["2 pending"])
})

test("a result that comes after another agent's change joins the current list", () => {
  const [first, second] = [add("1"), add("2")]
  const late = [user, first[0]!, ...second, ...complete("2", "agent"), first[1]!]
  const latest = (items: readonly TranscriptItem[]) =>
    listOf(items)?.latestTodos?.map((todo) => `${todo.id} ${todo.status}`)

  expect(latest(derive(...late))).toEqual(["2 completed", "1 pending"])
  expect(shown(derive(...late, ...complete("1")))).toEqual(["2 completed", "1 completed"])
})

test("a finished list is replaced by the to-dos of a later turn, and an unfinished one goes on", () => {
  const finished = [user, ...add("1"), ...complete("1")]

  expect(shown(derive(...finished, ...add("2")))).toEqual(["1 completed", "2 pending"])
  expect(shown(derive(...finished, user, ...add("2")))).toEqual(["2 pending"])
  expect(shown(derive(user, ...add("1"), user, ...add("2")))).toEqual(["1 pending", "2 pending"])
})

test("a list the user closed comes back with the agent's next change, and a late close is ignored", () => {
  const close = (toolCallId: string): Body => ({ type: "todo_list_closed", toolCallId })
  const first = call({ type: "add", id: "1", text: "One" }, undefined, "first")
  const next = call({ type: "add", id: "2", text: "Two" }, undefined, "next")

  expect(listOf(derive(user, ...first, close("first")))?.todosClosed).toBe(true)
  expect(listOf(derive(user, ...first, close("first"), ...next))?.todosClosed).toBeUndefined()
  expect(listOf(derive(user, ...first, ...next, close("first")))?.todosClosed).toBeUndefined()
})

test("a list sent whole keeps the id of a to-do that moved or was reworded", () => {
  const list = (...texts: string[]): TodoChange => ({
    type: "list",
    todos: texts.map((text) => ({ text, status: "pending" })),
  })
  const ids = (before: ReturnType<typeof applyTodoChange>, change: TodoChange) =>
    applyTodoChange(before, change, "b").map((todo) => todo.id)
  const before = applyTodoChange([], list("One", "Two", "Two"), "a")

  expect(before.map((todo) => todo.id)).toEqual(["a:0", "a:1", "a:2"])
  expect(ids(before, list("Two", "One", "Two"))).toEqual(["a:1", "a:0", "a:2"])
  expect(ids(before, list("One", "Two again", "Two"))).toEqual(["a:0", "a:1", "a:2"])
  expect(ids(before, list("Three", "One", "Two", "Two"))).toEqual(["b:0", "a:0", "a:1", "a:2"])
})

test("a list sent whole that replaces another gets ids of its own", () => {
  const list = (status: "completed" | "pending", ...texts: string[]): TodoChange => ({
    type: "list",
    todos: texts.map((text) => ({ text, status })),
  })
  const done = applyTodoChange([], list("completed", "One", "Two"), "a")
  const ids = (change: TodoChange) => applyTodoChange(done, change, "b").map((todo) => todo.id)

  expect(ids(list("pending", "Three", "Four"))).toEqual(["b:0", "b:1"])
  expect(ids(list("pending", "One", "Four"))).toEqual(["a:0", "b:1"])
})
