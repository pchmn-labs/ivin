import type { TodoStatus } from "@ivin/contracts/transcript"
import type { TodoChange } from "./harness-provider.ts"

const STATUSES = new Set<unknown>(["pending", "in_progress", "completed", "cancelled"])

export const isTodoStatus = (value: unknown): value is TodoStatus => STATUSES.has(value)

// The list an agent sent whole; `textField` names the field that holds a to-do's text.
export const todoListChange = (
  list: unknown,
  textField: string,
  statusOf: (status: unknown) => unknown = (status) => status,
): TodoChange | null => {
  if (!Array.isArray(list)) return null
  return {
    type: "list",
    todos: list.flatMap((entry: unknown) => {
      if (typeof entry !== "object" || entry === null) return []
      const fields = entry as Record<string, unknown>
      const text = fields[textField]
      const status = statusOf(fields["status"])
      return typeof text === "string"
        ? [{ text, status: isTodoStatus(status) ? status : "pending" }]
        : []
    }),
  }
}

export const inputField = (input: unknown, name: string): unknown =>
  typeof input === "object" && input !== null ? (input as Record<string, unknown>)[name] : undefined
