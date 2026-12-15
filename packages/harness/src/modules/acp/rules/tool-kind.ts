import type { ToolKind } from "@ivin/contracts/transcript"
import type { ToolActivity, ToolOutcome, ToolUse } from "../../../shared/harness-provider.ts"

const KINDS: Readonly<Record<string, ToolKind>> = {
  read: "read",
  edit: "edit",
  delete: "edit",
  move: "edit",
  search: "search",
  execute: "command",
}

// An ACP tool call's `kind`, in the port's terms.
export const toolKindOfAcp = (kind: string | null | undefined): ToolKind =>
  (kind != null && KINDS[kind]) || "other"

const commandOf = (input: unknown) =>
  typeof input === "object" &&
  input !== null &&
  "command" in input &&
  typeof input.command === "string"
    ? input.command
    : null

export const acpToolActivity =
  (toolKind: (name: string) => ToolKind) =>
  (call: ToolUse, _result: ToolOutcome): ToolActivity => {
    const command = toolKind(call.name) === "command" ? commandOf(call.input) : null
    if (command !== null) return { type: "shell", command }
    return { type: "other", text: JSON.stringify(call.input) ?? "" }
  }
