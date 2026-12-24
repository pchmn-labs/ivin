import { agentToolNames } from "@ivin/contracts/agent-tool"
import type { PluginMethod } from "@ivin/contracts/plugin"

export interface McpTool {
  readonly name: string
  readonly description: string
  readonly inputSchema: unknown
  readonly annotations?: { readonly readOnlyHint: boolean }
}

export type McpContent =
  | { readonly type: "text"; readonly text: string }
  | { readonly type: "image"; readonly data: string; readonly mimeType: string }

// The agent tools by MCP name, each with the method it calls.
export const toolsOf = (methods: ReadonlyArray<PluginMethod>) =>
  new Map(
    [...agentToolNames(methods)].map(([name, { method, plugin, description, args }]) => [
      name,
      {
        method,
        tool: {
          name,
          description: description ?? `The ${plugin} plugin's ${method}.`,
          inputSchema: args,
        },
      },
    ]),
  )

const isPart = (part: unknown): part is McpContent => {
  if (typeof part !== "object" || part === null) return false
  const { type, text, data, mimeType } = part as Record<string, unknown>
  return type === "text"
    ? typeof text === "string"
    : type === "image" && typeof data === "string" && typeof mimeType === "string"
}

export const instructionsOf = (tools: ReadonlyMap<string, unknown>): string => {
  const base =
    "ivin is the desktop app hosting this session. When the user asks for a diagram or another drawing, or when one explains better than text, write it in HTML with ivin's show_visual tool, which shows it in the transcript, rather than ASCII art, Mermaid or a page published elsewhere."
  const hasBrowser = [...tools.keys()].some((name) => name.startsWith("browser_"))
  return hasBrowser
    ? `${base} Prefer ivin's browser_* tools over external browser MCP servers when opening, reading or interacting with web pages so the page opens visibly inside this session's window with the user's sign-ins. Start with browser_list_pages or browser_new_page before calling browser_navigate or reading a page.`
    : base
}

// A string is text, `{ content: [...] }` of text and image parts goes as is, anything else as JSON.
export const contentOf = (result: unknown): McpContent[] => {
  if (typeof result === "string") return [{ type: "text", text: result }]
  const content =
    typeof result === "object" && result !== null && !Array.isArray(result)
      ? (result as { content?: unknown }).content
      : undefined
  if (Array.isArray(content) && content.every(isPart)) return content
  return [{ type: "text", text: JSON.stringify(result) }]
}
