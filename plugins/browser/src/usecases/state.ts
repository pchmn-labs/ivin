import type { ServerContext } from "@ivin/plugin-api/server"
import { allowedHostsFromSetting } from "../rules/site.ts"

export type ApprovalOutcome = "allowed" | "denied" | "cancelled"

export interface BrowserState {
  readonly ctx: ServerContext
  readonly sessionAllowed: Map<string, Set<string>>
  alwaysAllowed: Set<string>
  readonly pendingAlwaysAllowed: Map<string, number>
  readonly pendingApprovals: Map<string, Promise<ApprovalOutcome>>
  settingsWrite: Promise<void>
  storagePerProject: boolean
}

export const createState = (ctx: ServerContext): BrowserState => ({
  ctx,
  sessionAllowed: new Map(),
  alwaysAllowed: new Set(),
  pendingAlwaysAllowed: new Map(),
  pendingApprovals: new Map(),
  settingsWrite: Promise.resolve(),
  storagePerProject: false,
})

export const setAlwaysAllowed = (state: BrowserState, value: unknown) => {
  const next = new Set(allowedHostsFromSetting(value))
  for (const host of state.pendingAlwaysAllowed.keys()) next.add(host)
  state.alwaysAllowed = next
}

export const persistAlwaysAllowed = (state: BrowserState, host: string): Promise<void> => {
  state.pendingAlwaysAllowed.set(host, (state.pendingAlwaysAllowed.get(host) ?? 0) + 1)
  state.alwaysAllowed.add(host)
  const write = state.settingsWrite
    .catch(() => undefined)
    .then(() => {
      state.alwaysAllowed.add(host)
      return state.ctx.settings.set(
        "allowedSites",
        [...state.alwaysAllowed].map((entry) => ({ host: entry })),
      )
    })
    .finally(() => {
      const remaining = (state.pendingAlwaysAllowed.get(host) ?? 1) - 1
      if (remaining <= 0) state.pendingAlwaysAllowed.delete(host)
      else state.pendingAlwaysAllowed.set(host, remaining)
    })
  state.settingsWrite = write
  return write
}

export const allowedHostsFor = (state: BrowserState, sessionId: string): string[] => {
  const combined = new Set(state.alwaysAllowed)
  for (const host of state.sessionAllowed.get(sessionId) ?? []) combined.add(host)
  return [...combined]
}

export const driveOptionsFor = async (
  state: BrowserState,
  sessionId: string,
  signal: AbortSignal,
) => {
  const session = await state.ctx.sessions.get(sessionId)
  // The call may be cancelled during the read, and its action must then not reach the page.
  signal.throwIfAborted()
  return {
    allowedHosts: allowedHostsFor(state, sessionId),
    ...(session?.turnRunning && { agentTurn: { sessionId, turn: session.turn } }),
  }
}

export const isAllowedHost = (state: BrowserState, sessionId: string, host: string) =>
  state.alwaysAllowed.has(host) || state.sessionAllowed.get(sessionId)?.has(host) === true
