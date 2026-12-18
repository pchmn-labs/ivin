import type { McpServer } from "../../../shared/harness-provider.ts"

const text = (value: unknown): string | null => (typeof value === "string" ? value : null)

const field = (value: unknown, key: string): unknown =>
  typeof value === "object" && value !== null ? (value as Record<string, unknown>)[key] : undefined

// Agents name an MCP server's tool `mcp__<server>__<tool>` (Claude) or `<server>_<tool>` (OpenCode); only the exact names count, as another server's name may start the same.
const namesServer = (name: string, server: McpServer) =>
  server.tools.some(
    (tool) => name === `mcp__${server.name}__${tool}` || name === `${server.name}_${tool}`,
  )

// Whether a session/request_permission asks for a tool of one of these servers.
export const asksForServerTool = (params: unknown, servers: readonly McpServer[]): boolean => {
  if (servers.length === 0) return false
  const toolCall = field(params, "toolCall")
  // Never the title: for a shell call it is the command the model wrote. An agent that names its tools only there keeps asking.
  const names = [
    text(field(toolCall, "name")),
    text(field(field(field(toolCall, "_meta"), "claudeCode"), "toolName")),
  ].filter((name): name is string => name !== null)
  return names.some((name) => servers.some((server) => namesServer(name, server)))
}

// The `mcpServers` of session/new and session/load.
export const acpMcpServers = (servers: readonly McpServer[]) =>
  servers.map(({ name, command, args, env }) => ({
    name,
    command,
    args: [...args],
    env: Object.entries(env).map(([key, value]) => ({ name: key, value })),
  }))
