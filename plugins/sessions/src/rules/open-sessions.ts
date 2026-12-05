import type { Tab } from "@ivin/plugin-api/ui"

export const openSessions = <S extends { readonly id: string }>(
  sessions: ReadonlyArray<S>,
  tabs: ReadonlyArray<Tab>,
): ReadonlyArray<S> => {
  const byId = new Map(sessions.map((session) => [session.id, session]))
  return tabs.flatMap((tab) => ("sessionId" in tab ? (byId.get(tab.sessionId) ?? []) : []))
}
