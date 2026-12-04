import { tabKey, type ProjectTabs, type Tab } from "@ivin/contracts/tab"

export const selectedTabKey = (bar: ProjectTabs): string | null =>
  bar.selectedSessionId ??
  (bar.selectedPage === null
    ? null
    : tabKey({ kind: "page", page: bar.selectedPage, projectPath: bar.projectPath }))

export const withSelectedTab = (bar: ProjectTabs, tab: Tab | null): ProjectTabs => ({
  ...bar,
  selectedSessionId: tab?.kind === "session" ? tab.sessionId : null,
  selectedPage: tab?.kind === "page" ? tab.page : null,
})

// `keys` are `tabKey`s. Selects the next tab, else the previous, as the server does.
export const closeTabs = (bar: ProjectTabs, keys: ReadonlySet<string>): ProjectTabs =>
  bar.tabs.reduce((current, tab) => {
    const key = tabKey(tab)
    if (!keys.has(key)) return current
    const index = current.tabs.findIndex((each) => tabKey(each) === key)
    const rest = { ...current, tabs: current.tabs.filter((_, i) => i !== index) }
    return selectedTabKey(current) === key
      ? withSelectedTab(rest, current.tabs[index + 1] ?? current.tabs[index - 1] ?? null)
      : rest
  }, bar)
