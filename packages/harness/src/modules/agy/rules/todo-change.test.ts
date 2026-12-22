import { expect, test } from "vitest"
import { decodeAcpLines } from "../../acp/rules/decode-acp.ts"
import { statuses, todoChangesOf } from "../../../shared/test-todo-changes.ts"
import todo from "./fixtures/todo.jsonl?raw"
import { agyTasks } from "./subagent-transcript.ts"
import { todoChange } from "./todo-change.ts"

test("update_steps sends the whole list, whose status done is completed", () => {
  const lists = todoChangesOf(decodeAcpLines(todo, agyTasks), todoChange).map(({ change }) =>
    statuses(change),
  )

  expect(lists[0]).toEqual(["Say one: pending", "Say two: pending", "Say three: pending"])
  expect(lists[1]).toEqual(["Say one: in_progress", "Say two: pending", "Say three: pending"])
  expect(lists[2]).toEqual(["Say one: completed", "Say two: pending", "Say three: pending"])
})
