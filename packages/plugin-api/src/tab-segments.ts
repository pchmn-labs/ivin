import type { Tab, TabGroup } from "./types.ts"

export const keyOfTab = (tab: Tab): string =>
  "sessionId" in tab ? tab.sessionId : `${tab.view}\n${JSON.stringify(tab.params)}`

export type TabSegment =
  | { readonly tab: Tab }
  // `tabs` are the group's among the tabs given.
  | { readonly group: TabGroup; readonly tabs: ReadonlyArray<Tab> }

// What a tab bar or a list of tabs draws, in order: the tabs outside any group and the groups.
export const tabSegments = (
  tabs: ReadonlyArray<Tab>,
  groups: ReadonlyArray<TabGroup>,
): ReadonlyArray<TabSegment> => {
  const groupOf = new Map(
    groups.flatMap((group) => group.tabs.map((tab) => [keyOfTab(tab), group] as const)),
  )
  const drawn = new Set<TabGroup>()
  return tabs.flatMap((tab): ReadonlyArray<TabSegment> => {
    const group = groupOf.get(keyOfTab(tab))
    if (group === undefined) return [{ tab }]
    if (drawn.has(group)) return []
    drawn.add(group)
    return [{ group, tabs: tabs.filter((each) => groupOf.get(keyOfTab(each)) === group) }]
  })
}
