import { hostOf, withAllowedHost } from "../rules/site.ts"
import { isAllowedHost, type BrowserState } from "./state.ts"

export const ensureSiteAllowed = async (
  state: BrowserState,
  sessionId: string,
  url: string,
): Promise<string> => {
  const host = hostOf(url)
  if (host === null) {
    throw new Error(`Only http and https pages are supported (got "${url}").`)
  }
  if (isAllowedHost(state, sessionId, host)) return host

  const key = `${sessionId}\n${host}`
  const existing = state.pendingApprovals.get(key)
  if (existing !== undefined) {
    await existing
    return host
  }

  const asking = (async () => {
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
      return
    }
    if (choice === "always") {
      state.alwaysAllowed.add(host)
      const current = await state.ctx.settings.get("allowedSites")
      await state.ctx.settings.set("allowedSites", withAllowedHost(current, host))
      return
    }
    throw new Error(
      choice === null
        ? `Approval for ${host} was not answered.`
        : `The user denied access to ${host}.`,
    )
  })()

  state.pendingApprovals.set(key, asking)
  try {
    await asking
    return host
  } finally {
    if (state.pendingApprovals.get(key) === asking) state.pendingApprovals.delete(key)
  }
}
