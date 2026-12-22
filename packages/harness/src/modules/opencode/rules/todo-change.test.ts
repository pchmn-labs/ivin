import { expect, test } from "vitest"
import { decodeAcpLines } from "../../acp/rules/decode-acp.ts"
import { statuses, todoChangesOf } from "../../../shared/test-todo-changes.ts"
import { openCodeTasks } from "./background-tasks.ts"
import todoSubagent from "./fixtures/todo-subagent.jsonl?raw"
import todo from "./fixtures/todo.jsonl?raw"
import { todoChange } from "./todo-change.ts"

const listsOf = (fixture: string) =>
  todoChangesOf(decodeAcpLines(fixture, openCodeTasks), todoChange)

test("todowrite sends the whole list, though the call starts with an empty input", () => {
  const lists = listsOf(todo)

  expect(lists.length).toBeGreaterThan(1)
  expect(lists.every(({ agent }) => agent === "main")).toBe(true)
  expect(statuses(lists.at(-1)!.change)).toEqual([
    "say one: completed",
    "say two: completed",
    "say three: completed",
  ])
})

test("a subagent's todowrite is under the call that started it", () => {
  const lists = listsOf(todoSubagent)

  expect(lists.some(({ agent }) => agent === "main")).toBe(false)
  expect(lists.map(({ change }) => statuses(change))).toEqual([
    ["Print one: in_progress", "Print two: pending"],
    ["Print one: completed", "Print two: in_progress"],
    ["Print one: completed", "Print two: completed"],
  ])
})
