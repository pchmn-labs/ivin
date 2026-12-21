import type { PluginCommand } from "./plugin.ts"

const MAX_NAME = 64

// The tools `ivin mcp` serves itself, on every session; no plugin command takes their names.
export const builtInAgentTools = [
  "link",
  "rename_session",
  "list_sessions",
  "read_session",
  "send_to_session",
] as const

// MCP tool names allow letters, digits, `_` and `-`, up to 64 characters; a command id has dots.
const baseName = (command: string) => command.replaceAll(/[^A-Za-z0-9_-]/g, "_").slice(0, MAX_NAME)

// The agent tools by the MCP name `ivin mcp` gives them; a name two commands share gets a number, in command order.
export const agentToolNames = (commands: ReadonlyArray<PluginCommand>) => {
  const byName = new Map<string, PluginCommand>()
  const taken = (name: string) => byName.has(name) || builtInAgentTools.some((b) => b === name)
  const tools = commands
    .filter(({ input }) => input !== undefined)
    .toSorted((a, b) => (a.command < b.command ? -1 : a.command > b.command ? 1 : 0))
  for (const tool of tools) {
    const base = baseName(tool.command)
    let name = base
    for (let n = 2; taken(name); n += 1) name = `${base.slice(0, MAX_NAME - `_${n}`.length)}_${n}`
    byName.set(name, tool)
  }
  return byName
}
