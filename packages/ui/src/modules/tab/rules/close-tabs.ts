import { tabKey, type ProjectTabs } from "@ivin/contracts/tab"
import { gatherGroups } from "@ivin/contracts/tab-groups"
import { groupedKeysOf, withGroupedKeys } from "./grouped-bar.ts"
import { selectedTabKey, withSelectedTab } from "./selected-tab.ts"

// `keys` are `tabKey`s. Selects the next tab, else the previous, as the server does.
export const closeTabs = (bar: ProjectTabs, keys: ReadonlySet<string>): ProjectTabs => {
  if (keys.size === 0) return bar
  const left = bar.tabs.reduce((current, tab) => {
    const key = tabKey(tab)
    if (!keys.has(key)) return current
    const index = current.tabs.findIndex((each) => tabKey(each) === key)
    const rest = { ...current, tabs: current.tabs.filter((_, i) => i !== index) }
    return selectedTabKey(current) === key
      ? withSelectedTab(rest, current.tabs[index + 1] ?? current.tabs[index - 1] ?? null)
      : rest
  }, bar)
  return withGroupedKeys(left, gatherGroups(groupedKeysOf(left)))
}
