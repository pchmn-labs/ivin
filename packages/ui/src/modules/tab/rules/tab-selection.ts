import { tabKey, type ProjectTabs } from "@ivin/contracts/tab"
import { selectedTabKey } from "./selected-tab.ts"

// `shown` is the tab that was on screen: once another is, the selection is over.
export interface TabSelection {
  readonly projectPath: string
  readonly shown: string
  readonly keys: ReadonlyArray<string>
}

// `tabKey`s in the bar's order, the shown tab's among them; empty unless there are several.
export const keysSelectedTogether = (
  bar: ProjectTabs,
  selection: TabSelection | null,
): ReadonlyArray<string> => {
  if (selection === null || selection.projectPath !== bar.projectPath) return []
  if (selection.shown !== selectedTabKey(bar)) return []
  const wanted = new Set([...selection.keys, selection.shown])
  const keys = bar.tabs.map(tabKey).filter((key) => wanted.has(key))
  return keys.length > 1 ? keys : []
}

// `range` takes the tabs of `drawn` from the shown one to `key`; `toggle` adds `key` or takes it out.
export const extendSelection = (
  bar: ProjectTabs,
  selection: TabSelection | null,
  key: string,
  by: "range" | "toggle",
  drawn: ReadonlyArray<string>,
): TabSelection | null => {
  const shown = selectedTabKey(bar)
  if (shown === null) return null
  const { projectPath } = bar
  if (by === "toggle") {
    const current = keysSelectedTogether(bar, selection)
    const keys = current.includes(key) ? current.filter((each) => each !== key) : [...current, key]
    return { projectPath, shown, keys }
  }
  const all = bar.tabs.map(tabKey)
  const ends = [all.indexOf(shown), all.indexOf(key)]
  const between = all.slice(Math.min(...ends), Math.max(...ends) + 1)
  return { projectPath, shown, keys: between.filter((each) => drawn.includes(each)) }
}
