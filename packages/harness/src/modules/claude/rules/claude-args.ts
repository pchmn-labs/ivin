import type { RunOptions } from "@ivin/contracts/session"
import type { McpServer } from "../../../shared/harness-provider.ts"

const ARGS = [
  "-p",
  "--output-format",
  "stream-json",
  "--input-format",
  "stream-json",
  "--verbose",
  "--include-partial-messages",
]

export const addDirArgs = (directories: readonly string[]) =>
  directories.flatMap((directory) => ["--add-dir", directory])

const mcpArgs = (servers: readonly McpServer[]) =>
  servers.length === 0
    ? []
    : [
        "--mcp-config",
        JSON.stringify({
          mcpServers: Object.fromEntries(
            servers.map(({ name, command, args, env }) => [
              name,
              { type: "stdio", command, args: [...args], env },
            ]),
          ),
        }),
        // A server's name alone allows every tool it serves.
        "--allowedTools",
        ...servers.map(({ name }) => `mcp__${name}`),
      ]

export const claudeArgs = (
  { model, effort, permissionMode }: RunOptions,
  providerSessionId: string | null,
  extraDirectories: readonly string[] = [],
  // The last assistant line the resumed conversation keeps.
  resumeAt: string | null = null,
  promptSuggestions = true,
  thinkingText = true,
  mcpServers: readonly McpServer[] = [],
  persist = true,
) => [
  ...ARGS,
  ...(persist ? [] : ["--no-session-persistence"]),
  ...mcpArgs(mcpServers),
  // Without it the thinking blocks come back empty.
  ...(thinkingText ? ["--thinking-display", "summarized"] : []),
  "--permission-prompt-tool",
  "stdio",
  // Claude Code also skips it when the user turned prompt suggestions off in its own settings.
  ...(promptSuggestions ? ["--prompt-suggestions"] : []),
  "--model",
  model,
  "--effort",
  effort,
  "--permission-mode",
  permissionMode,
  ...addDirArgs(extraDirectories),
  ...(providerSessionId === null ? [] : ["--resume", providerSessionId]),
  ...(resumeAt === null ? [] : ["--resume-session-at", resumeAt]),
]
