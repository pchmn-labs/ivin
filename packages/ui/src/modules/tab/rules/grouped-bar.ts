import { tabKey, type ProjectTabs } from "@ivin/contracts/tab"
import type { GroupedKeys } from "@ivin/contracts/tab-groups"

export const groupedKeysOf = (bar: ProjectTabs): GroupedKeys => ({
  keys: bar.tabs.map(tabKey),
  groups: bar.groups,
})

// `keys` name every tab of the bar.
export const withGroupedKeys = (bar: ProjectTabs, { keys, groups }: GroupedKeys): ProjectTabs => {
  const byKey = new Map(bar.tabs.map((tab) => [tabKey(tab), tab]))
  return { ...bar, tabs: keys.flatMap((key) => byKey.get(key) ?? []), groups }
}
