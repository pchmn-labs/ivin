// ⌘9 goes to the last tab, as in a browser.
export const GO_TO_TAB_NUMBERS = [1, 2, 3, 4, 5, 6, 7, 8] as const

export type TabTarget = { readonly by: 1 | -1 } | { readonly at: number } | "last"

// The index of the tab to select, or null when that is no change.
export const tabToSelect = (count: number, selected: number, target: TabTarget): number | null => {
  const index =
    target === "last"
      ? count - 1
      : "at" in target
        ? target.at
        : selected < 0
          ? target.by > 0
            ? 0
            : count - 1
          : (selected + target.by + count) % count
  return index < 0 || index >= count || index === selected ? null : index
}
