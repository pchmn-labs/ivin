import type { ToolCallItem } from "./transcript.ts"

type Fields = Readonly<Record<string, unknown>>

const fieldsOf = (value: unknown): Fields =>
  typeof value === "object" && value !== null ? (value as Fields) : {}

// The tool of ivin's MCP server a call may name: `mcp__ivin__<tool>` (Claude), `ivin_<tool>` (OpenCode), or in the input of `call_mcp_tool` (Antigravity).
export const ivinToolOf = ({
  name,
  input,
}: Pick<ToolCallItem, "name" | "input">): { tool: string; input: Fields } | null => {
  const fields = fieldsOf(input)
  if (name === "call_mcp_tool")
    return fields["ServerName"] === "ivin" && typeof fields["ToolName"] === "string"
      ? { tool: fields["ToolName"], input: fieldsOf(fields["Arguments"]) }
      : null
  const tool = /^(?:mcp__ivin__|ivin_)(.+)$/.exec(name)?.[1]
  return tool === undefined ? null : { tool, input: fields }
}
