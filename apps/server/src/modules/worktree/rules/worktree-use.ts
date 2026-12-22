import type { WorktreeUse } from "@ivin/contracts/worktree"

export interface SessionInWorktree {
  readonly working: boolean
  readonly tabOpen: boolean
  // True for an agent idle between two turns too.
  readonly agentRunning: boolean
}

export const worktreeUse = (
  sessions: readonly SessionInWorktree[],
  terminalOpen: boolean,
): WorktreeUse | null => {
  if (sessions.some((session) => session.working && session.agentRunning)) return "agent"
  if (sessions.some((session) => session.tabOpen)) return "tab"
  if (sessions.some((session) => session.agentRunning)) return "agent"
  return terminalOpen ? "terminal" : null
}
