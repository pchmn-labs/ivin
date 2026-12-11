// ⌘9 goes to the last tab, as in a browser.
export const GO_TO_TAB_NUMBERS = [1, 2, 3, 4, 5, 6, 7, 8] as const

export type TabTarget = { readonly by: 1 | -1 } | { readonly at: number } | "last"

export const goToTabCommand = (n: number) => `tab.goTo${n}`

// The index of the tab to select, or null when that is no change.
export const tabToSelect = (count: number, selected: number, target: TabTarget): number | null => {
  const index = targetIndex(count, selected, target)
  return index < 0 || index >= count || index === selected ? null : index
}

const targetIndex = (count: number, selected: number, target: TabTarget) => {
  if (target === "last") return count - 1
  if ("at" in target) return target.at
  if (selected < 0) return target.by > 0 ? 0 : count - 1
  return (selected + target.by + count) % count
}
