import { pageTabKey, type ProjectTabs, type Tab } from "@ivin/contracts/tab"

export const selectedTabKey = (bar: ProjectTabs): string | null =>
  bar.selectedSessionId ?? (bar.selectedPage === null ? null : pageTabKey(bar.selectedPage))

export const withSelectedTab = (bar: ProjectTabs, tab: Tab | null): ProjectTabs => ({
  ...bar,
  selectedSessionId: tab?.kind === "session" ? tab.sessionId : null,
  selectedPage: tab?.kind === "page" ? tab.page : null,
})
