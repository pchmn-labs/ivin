import type { TodoChange, ToolUse } from "../../../shared/harness-provider.ts"
import { inputField, todoListChange } from "../../../shared/todo-list-change.ts"

export const todoChange = (call: ToolUse): TodoChange | null =>
  call.name === "update_steps"
    ? todoListChange(inputField(call.input, "steps"), "title", (status) =>
        status === "done" ? "completed" : status,
      )
    : null
