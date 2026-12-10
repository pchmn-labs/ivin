import type { RunOptions } from "@ivin/contracts/session"

const ARGS = [
  "-p",
  "--output-format",
  "stream-json",
  "--input-format",
  "stream-json",
  "--verbose",
  "--include-partial-messages",
  // Without it the thinking blocks come back empty.
  "--thinking-display",
  "summarized",
  "--permission-prompt-tool",
  "stdio",
]

export const addDirArgs = (directories: readonly string[]) =>
  directories.flatMap((directory) => ["--add-dir", directory])

export const claudeArgs = (
  { model, effort, permissionMode }: RunOptions,
  providerSessionId: string | null,
  extraDirectories: readonly string[] = [],
  // The last assistant line the resumed conversation keeps.
  resumeAt: string | null = null,
  promptSuggestions = true,
) => [
  ...ARGS,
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
