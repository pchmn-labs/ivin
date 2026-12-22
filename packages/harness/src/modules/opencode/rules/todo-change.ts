import type { TodoChange, ToolUse } from "../../../shared/harness-provider.ts"
import { inputField, todoListChange } from "../../../shared/todo-list-change.ts"

export const todoChange = (call: ToolUse): TodoChange | null =>
  call.name === "todowrite" ? todoListChange(inputField(call.input, "todos"), "content") : null
