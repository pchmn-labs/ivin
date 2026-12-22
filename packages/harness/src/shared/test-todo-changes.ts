import type { HarnessOutput } from "@ivin/contracts/transcript"
import type { TodoChange, ToolOutcome, ToolUse } from "./harness-provider.ts"

// Each change the calls of a recorded run make, under the call that started the agent, or "main".
export const todoChangesOf = (
  outputs: readonly HarnessOutput[],
  todoChange: (call: ToolUse, result: ToolOutcome) => TodoChange | null,
) =>
  outputs.flatMap((result) => {
    if (result.type !== "tool_result" || result.isError) return []
    const call = outputs.find(
      (o): o is Extract<HarnessOutput, { type: "tool_call" }> =>
        o.type === "tool_call" && o.toolCallId === result.toolCallId,
    )
    const change = call && todoChange(call, result)
    return change ? [{ agent: call.parentToolCallId ?? "main", change }] : []
  })

export const statuses = (change: TodoChange) =>
  change.type === "list" ? change.todos.map((todo) => `${todo.text}: ${todo.status}`) : change
