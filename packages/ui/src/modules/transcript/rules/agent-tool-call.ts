import type { ToolCallItem } from "@ivin/contracts/transcript"
import type { AgentToolWords } from "@ivin/plugin-api/ui"

export interface AgentToolContribution {
  readonly pluginId: string
  // The name `ivin mcp` gives the tool.
  readonly tool: string
  readonly words: Omit<AgentToolWords, "label"> & {
    // Null once the plugin's function threw or returned no text.
    readonly label: (...args: Parameters<AgentToolWords["label"]>) => string | null
  }
}

type Call = Pick<ToolCallItem, "name" | "input">
type Fields = Readonly<Record<string, unknown>>

const fieldsOf = (value: unknown): Fields =>
  typeof value === "object" && value !== null ? (value as Fields) : {}

// The tool of ivin's MCP server a call may name: `mcp__ivin__<tool>` (Claude), `ivin_<tool>` (OpenCode), or in the input of `call_mcp_tool` (Antigravity).
const ivinToolOf = ({ name, input }: Call): { tool: string; input: Fields } | null => {
  const fields = fieldsOf(input)
  if (name === "call_mcp_tool")
    return fields["ServerName"] === "ivin" && typeof fields["ToolName"] === "string"
      ? { tool: fields["ToolName"], input: fieldsOf(fields["Arguments"]) }
      : null
  const tool = /^(?:mcp__ivin__|ivin_)(.+)$/.exec(name)?.[1]
  return tool === undefined ? null : { tool, input: fields }
}

const describedTool = (call: Call, tools: ReadonlyArray<AgentToolContribution>) => {
  if (tools.length === 0) return null
  const called = ivinToolOf(call)
  const found = called && tools.find(({ tool }) => tool === called.tool)
  return found ? { words: found.words, input: called.input } : null
}

export const agentToolLabel = (
  call: Call & Pick<ToolCallItem, "status">,
  tools: ReadonlyArray<AgentToolContribution>,
) => {
  const described = describedTool(call, tools)
  const label = described?.words.label(described.input, call.status === "done")
  return described && label ? { icon: described.words.icon, label } : null
}

export const agentToolSummary = (call: Call, tools: ReadonlyArray<AgentToolContribution>) =>
  describedTool(call, tools)?.words.summary ?? null
