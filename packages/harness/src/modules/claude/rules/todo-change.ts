import type { TodoChange, ToolOutcome, ToolUse } from "../../../shared/harness-provider.ts"
import { inputField, isTodoStatus, todoListChange } from "../../../shared/todo-list-change.ts"

// A subagent's result line has no structured result, so the id is read from the text for both agents.
const CREATED = /^Task #(\S+) created successfully/

const text = (value: unknown) => (typeof value === "string" ? value : undefined)

export const todoChange = (call: ToolUse, result: ToolOutcome): TodoChange | null => {
  if (call.name === "TodoWrite") return todoListChange(inputField(call.input, "todos"), "content")
  const subject = text(inputField(call.input, "subject"))
  if (call.name === "TaskCreate") {
    const id = CREATED.exec(result.output)?.[1]
    return id === undefined || subject === undefined ? null : { type: "add", id, text: subject }
  }
  if (call.name !== "TaskUpdate") return null
  const id = text(inputField(call.input, "taskId"))
  if (id === undefined) return null
  const status = inputField(call.input, "status")
  if (status === "deleted") return { type: "remove", id }
  if (subject === undefined && !isTodoStatus(status)) return null
  return {
    type: "update",
    id,
    ...(subject === undefined ? {} : { text: subject }),
    ...(isTodoStatus(status) ? { status } : {}),
  }
}
