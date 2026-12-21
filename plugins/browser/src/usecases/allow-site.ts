import { hostOf } from "../rules/site.ts"
import {
  isAllowedHost,
  persistAlwaysAllowed,
  type ApprovalOutcome,
  type BrowserState,
} from "./state.ts"

const waitWithSignal = <T>(promise: Promise<T>, signal: AbortSignal): Promise<T | "aborted"> => {
  if (signal.aborted) return Promise.resolve("aborted")
  return new Promise((resolve, reject) => {
    const onAbort = () => resolve("aborted")
    signal.addEventListener("abort", onAbort, { once: true })
    promise.then(
      (value) => {
        signal.removeEventListener("abort", onAbort)
        resolve(value)
      },
      (error: unknown) => {
        signal.removeEventListener("abort", onAbort)
        reject(error instanceof Error ? error : new Error(String(error)))
      },
    )
  })
}

export const ensureSiteAllowed = async (
  state: BrowserState,
  sessionId: string,
  url: string,
  signal: AbortSignal,
): Promise<string> => {
  const host = hostOf(url)
  if (host === null) {
    throw new Error(`Only http and https pages are supported (got "${url}").`)
  }

  for (;;) {
    if (signal.aborted) throw new Error(`Approval for ${host} was not answered.`)
    if (isAllowedHost(state, sessionId, host)) return host

    const key = `${sessionId}\n${host}`
    const existing = state.pendingApprovals.get(key)
    if (existing !== undefined) {
      const outcome = await waitWithSignal(existing, signal)
      if (outcome === "aborted") throw new Error(`Approval for ${host} was not answered.`)
      if (outcome === "allowed") return host
      if (outcome === "denied") throw new Error(`The user denied access to ${host}.`)
      // The first caller was cancelled; loop so this uncancelled caller asks for its own approval.
      continue
    }

    const asking = (async (): Promise<ApprovalOutcome> => {
      const choice = await state.ctx.approvals.request(sessionId, {
        title: `Allow the agent on ${host}?`,
        detail: "It can read and act on pages on this site.",
        choices: [
          { id: "session", label: "Allow for this session" },
          { id: "always", label: "Always allow" },
          { id: "deny", label: "Deny", deny: true },
        ],
      })
      if (choice === "session") {
        const hosts = state.sessionAllowed.get(sessionId) ?? new Set<string>()
        hosts.add(host)
        state.sessionAllowed.set(sessionId, hosts)
        return "allowed"
      }
      if (choice === "always") {
        await persistAlwaysAllowed(state, host)
        return "allowed"
      }
      return choice === null ? "cancelled" : "denied"
    })()

    state.pendingApprovals.set(key, asking)
    let outcome: ApprovalOutcome
    try {
      outcome = await asking
    } finally {
      if (state.pendingApprovals.get(key) === asking) state.pendingApprovals.delete(key)
    }
    if (outcome === "allowed") return host
    throw new Error(
      outcome === "cancelled"
        ? `Approval for ${host} was not answered.`
        : `The user denied access to ${host}.`,
    )
  }
}
