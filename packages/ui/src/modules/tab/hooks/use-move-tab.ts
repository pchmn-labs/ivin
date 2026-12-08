import { useAtomSet, useAtomValue } from "@effect/atom-react"
import { tabKey } from "@ivin/contracts/tab"
import type { ReorderPlacement } from "@ivin/plugin-api/ui"
import { tabsOf } from "../atoms/list-tabs.ts"
import { reorderTabsAtom } from "../atoms/reorder-tabs.ts"
import { moveTab } from "../rules/reorder.ts"

// Takes `tabKey`s.
export const useMoveTab = (projectPath: string) => {
  const { tabs } = useAtomValue(tabsOf(projectPath).value)
  const reorder = useAtomSet(reorderTabsAtom)
  return (moved: string, target: string, placement: ReorderPlacement) => {
    const keys = tabs.map(tabKey)
    const next = moveTab(keys, moved, target, placement)
    if (next.some((key, index) => key !== keys[index])) reorder({ projectPath, keys: next })
  }
}
