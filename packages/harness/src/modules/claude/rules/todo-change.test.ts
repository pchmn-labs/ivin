import { expect, test } from "vitest"
import { statuses, todoChangesOf } from "../../../shared/test-todo-changes.ts"
import { decodeClaudeLine } from "./decode-claude-line.ts"
import todoSubagent from "./fixtures/todo-subagent.jsonl?raw"
import todoTasks from "./fixtures/todo-tasks.jsonl?raw"
import todoWriteSubagent from "./fixtures/todo-write-subagent.jsonl?raw"
import todoWrite from "./fixtures/todo-write.jsonl?raw"
import { todoChange } from "./todo-change.ts"

const changesOf = (fixture: string) =>
  todoChangesOf(
    fixture
      .split("\n")
      .filter((line) => line !== "")
      .flatMap(decodeClaudeLine),
    todoChange,
  )

test("TaskCreate adds a to-do under the id its result gives, and TaskUpdate changes its status", () => {
  expect(changesOf(todoTasks).map(({ change }) => change)).toEqual([
    { type: "add", id: "1", text: "Print one" },
    { type: "add", id: "2", text: "Print two" },
    { type: "add", id: "3", text: "Print three" },
    { type: "update", id: "1", status: "in_progress" },
    { type: "update", id: "1", status: "completed" },
    { type: "update", id: "2", status: "in_progress" },
    { type: "update", id: "2", status: "completed" },
    { type: "update", id: "3", status: "completed" },
  ])
})

test("a subagent's TaskCreate gives its id though its result has no structured part", () => {
  const changes = changesOf(todoSubagent)
  const main = changes.filter(({ agent }) => agent === "main").map(({ change }) => change)
  const subagent = changes.filter(({ agent }) => agent !== "main").map(({ change }) => change)

  expect(main).toEqual([
    { type: "add", id: "1", text: "Ask a subagent" },
    { type: "update", id: "1", status: "completed" },
  ])
  expect(subagent.slice(0, 2)).toEqual([
    { type: "add", id: "2", text: "Print one" },
    { type: "add", id: "3", text: "Print two" },
  ])
})

test("TodoWrite sends the whole list", () => {
  expect(changesOf(todoWrite).map(({ change }) => statuses(change))).toEqual([
    ["Print one: in_progress", "Print two: pending", "Print three: pending"],
    ["Print one: completed", "Print two: in_progress", "Print three: pending"],
    ["Print one: completed", "Print two: completed", "Print three: completed"],
  ])
})

test("a subagent's TodoWrite is under the call that started it", () => {
  const subagent = changesOf(todoWriteSubagent).filter(({ agent }) => agent !== "main")

  expect(subagent.map(({ change }) => statuses(change)).at(-1)).toEqual([
    "Print one: completed",
    "Print two: completed",
  ])
})

test("a to-do the agent deletes leaves the list, and an update of its other fields changes nothing", () => {
  const update = (input: object) => todoChange({ name: "TaskUpdate", input }, { output: "" })

  expect(update({ taskId: "2", status: "deleted" })).toEqual({ type: "remove", id: "2" })
  expect(update({ taskId: "2", owner: "me" })).toBeNull()
})
