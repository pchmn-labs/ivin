import type { SessionTab, Tab } from "@ivin/plugin-api/ui"

// The sessions with a tab, in tab bar order.
export const openSessionTabs = <S extends { readonly id: string }>(
  sessions: ReadonlyArray<S>,
  tabs: ReadonlyArray<Tab>,
): ReadonlyArray<{ readonly session: S; readonly tab: SessionTab }> => {
  const byId = new Map(sessions.map((session) => [session.id, session]))
  return tabs.flatMap((tab) => {
    const session = "sessionId" in tab ? byId.get(tab.sessionId) : undefined
    return "sessionId" in tab && session !== undefined ? [{ session, tab }] : []
  })
}
