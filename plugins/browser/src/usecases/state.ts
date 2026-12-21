import type { ServerContext } from "@ivin/plugin-api/server"
import { allowedHostsFromSetting } from "../rules/site.ts"

export type ApprovalOutcome = "allowed" | "denied" | "cancelled"

export interface BrowserState {
  readonly ctx: ServerContext
  readonly sessionAllowed: Map<string, Set<string>>
  alwaysAllowed: Set<string>
  readonly pendingApprovals: Map<string, Promise<ApprovalOutcome>>
  settingsWrite: Promise<void>
  storagePerProject: boolean
}

export const createState = (ctx: ServerContext): BrowserState => ({
  ctx,
  sessionAllowed: new Map(),
  alwaysAllowed: new Set(),
  pendingApprovals: new Map(),
  settingsWrite: Promise.resolve(),
  storagePerProject: false,
})

export const setAlwaysAllowed = (state: BrowserState, value: unknown) => {
  state.alwaysAllowed = new Set(allowedHostsFromSetting(value))
}

export const persistAlwaysAllowed = (state: BrowserState, host: string): Promise<void> => {
  state.alwaysAllowed.add(host)
  const write = state.settingsWrite
    .catch(() => undefined)
    .then(() =>
      state.ctx.settings.set(
        "allowedSites",
        [...state.alwaysAllowed].map((entry) => ({ host: entry })),
      ),
    )
  state.settingsWrite = write
  return write
}

export const allowedHostsFor = (state: BrowserState, sessionId: string): string[] => {
  const combined = new Set(state.alwaysAllowed)
  for (const host of state.sessionAllowed.get(sessionId) ?? []) combined.add(host)
  return [...combined]
}

export const isAllowedHost = (state: BrowserState, sessionId: string, host: string) =>
  state.alwaysAllowed.has(host) || state.sessionAllowed.get(sessionId)?.has(host) === true
