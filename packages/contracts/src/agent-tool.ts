import type { PluginMethod } from "./plugin.ts"

const MAX_NAME = 64

// The tools `ivin mcp` serves itself, on every session; no plugin's method takes their names.
export const builtInAgentTools = [
  "link",
  "rename_session",
  "list_sessions",
  "read_session",
  "send_to_session",
  "list_harnesses",
  "create_session",
  "show_visual",
] as const

// What `ivin mcp` tells every agent, before what the plugins add.
export const ivinInstructions =
  "ivin is the desktop app hosting this session. When the user asks for a diagram or another drawing, or when one explains better than text, write it in HTML with ivin's show_visual tool, which shows it in the transcript, rather than ASCII art, Mermaid or a page published elsewhere."

// MCP tool names allow letters, digits, `_` and `-`, up to 64 characters; a method id has a dot.
export const agentToolName = (method: string) =>
  method.replaceAll(/[^A-Za-z0-9_-]/g, "_").slice(0, MAX_NAME)

// The agent tools by the MCP name `ivin mcp` gives them; a name two methods share gets a number, in method order.
export const agentToolNames = (methods: ReadonlyArray<PluginMethod>) => {
  const byName = new Map<string, PluginMethod>()
  const taken = (name: string) => byName.has(name) || builtInAgentTools.some((b) => b === name)
  const tools = methods
    .filter(({ agentTool }) => agentTool)
    .toSorted((a, b) => (a.method < b.method ? -1 : a.method > b.method ? 1 : 0))
  for (const tool of tools) {
    const base = agentToolName(tool.method)
    let name = base
    for (let n = 2; taken(name); n += 1) name = `${base.slice(0, MAX_NAME - `_${n}`.length)}_${n}`
    byName.set(name, tool)
  }
  return byName
}
