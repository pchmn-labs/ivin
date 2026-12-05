import type { Tab } from "@ivin/plugin-api/ui"

export const inactiveSessions = <S extends { readonly id: string; readonly projectPath: string }>(
  sessions: ReadonlyArray<S>,
  tabs: ReadonlyArray<Tab>,
  projectPath: string | null,
): ReadonlyArray<S> => {
  const open = new Set(tabs.flatMap((tab) => ("sessionId" in tab ? [tab.sessionId] : [])))
  return sessions.filter((session) => session.projectPath === projectPath && !open.has(session.id))
}
