import { Context } from "effect"
import { loginShell, type ShellCommand, terminalEnv } from "../rules/terminal-launch.ts"

export interface TerminalLaunch extends ShellCommand {
  readonly env: Record<string, string>
}

// Read per terminal, so a test provides its own shell without touching `process.env`.
export const TerminalLaunchOf = Context.Reference<(sessionId: string) => TerminalLaunch>(
  "ivin/server/TerminalLaunch",
  {
    defaultValue: () => (sessionId) => ({
      ...loginShell(process.env, process.platform),
      env: terminalEnv(process.env, sessionId),
    }),
  },
)
