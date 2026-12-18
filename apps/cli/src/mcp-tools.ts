import type { PluginCommand } from "@ivin/contracts/plugin"

export interface McpTool {
  readonly name: string
  readonly description: string
  readonly inputSchema: unknown
}

export type McpContent =
  | { readonly type: "text"; readonly text: string }
  | { readonly type: "image"; readonly data: string; readonly mimeType: string }

// MCP tool names allow letters, digits, `_` and `-`, up to 64 characters; a command id has dots.
export const toolNameOf = (command: string) =>
  command.replaceAll(/[^A-Za-z0-9_-]/g, "_").slice(0, 64)

// The agent tools by MCP name; a second command with the same name is left out.
export const toolsOf = (commands: ReadonlyArray<PluginCommand>) => {
  const byName = new Map<string, { readonly tool: McpTool; readonly command: string }>()
  for (const { command, plugin, description, input } of commands) {
    if (input === undefined) continue
    const name = toolNameOf(command)
    if (byName.has(name)) continue
    byName.set(name, {
      command,
      tool: {
        name,
        description: description ?? `The ${plugin} plugin's ${command}.`,
        inputSchema: input,
      },
    })
  }
  return byName
}

const isPart = (part: unknown): part is McpContent => {
  if (typeof part !== "object" || part === null) return false
  const { type, text, data, mimeType } = part as Record<string, unknown>
  return type === "text"
    ? typeof text === "string"
    : type === "image" && typeof data === "string" && typeof mimeType === "string"
}

// A string is text, `{ content: [...] }` of text and image parts goes as is, anything else as JSON.
export const contentOf = (result: unknown): McpContent[] => {
  if (typeof result === "string") return [{ type: "text", text: result }]
  const content =
    typeof result === "object" && result !== null && !Array.isArray(result)
      ? (result as { content?: unknown }).content
      : undefined
  if (Array.isArray(content) && content.length > 0 && content.every(isPart)) return content
  return [{ type: "text", text: JSON.stringify(result) }]
}
