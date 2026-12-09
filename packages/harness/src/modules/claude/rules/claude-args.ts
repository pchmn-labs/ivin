import type { RunOptions } from "@ivin/contracts/session"

const ARGS = [
  "-p",
  "--output-format",
  "stream-json",
  "--input-format",
  "stream-json",
  "--verbose",
  "--include-partial-messages",
  // Claude Code skips it when the user turned prompt suggestions off in its settings.
  "--prompt-suggestions",
  // Without it the thinking blocks come back empty.
  "--thinking-display",
  "summarized",
  "--permission-prompt-tool",
  "stdio",
]

// `messageId`: the last assistant line the resumed conversation keeps; `dropsTurn`: the prompt it discards.
export interface ResumeAt {
  readonly messageId: string
  readonly dropsTurn: string
}

export const claudeArgs = (
  { model, effort, permissionMode }: RunOptions,
  providerSessionId: string | null,
  extraDirectories: readonly string[] = [],
  resumeAt: ResumeAt | null = null,
) => [
  ...ARGS,
  "--model",
  model,
  "--effort",
  effort,
  "--permission-mode",
  permissionMode,
  ...extraDirectories.flatMap((directory) => ["--add-dir", directory]),
  ...(providerSessionId === null ? [] : ["--resume", providerSessionId]),
  ...(providerSessionId === null || resumeAt === null
    ? []
    : ["--resume-session-at", resumeAt.messageId, "--resume-drops-turn", resumeAt.dropsTurn]),
]
