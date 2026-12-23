import { useAtomValue } from "@effect/atom-react"
import type { ReorderPlacement } from "@ivin/plugin-api/ui"
import { tabsOf } from "../atoms/list-tabs.ts"
import { groupedKeysOf } from "../rules/grouped-bar.ts"
import { landingOf } from "../rules/move-in-groups.ts"
import { useLandTab } from "./use-tabs-reorder.ts"

// Takes `tabKey`s.
export const useMoveTab = (projectPath: string) => {
  const bar = groupedKeysOf(useAtomValue(tabsOf(projectPath).value))
  const land = useLandTab(projectPath)
  return (moved: string, target: string, placement: ReorderPlacement) =>
    land(moved, landingOf(bar, moved, { tab: target }, placement, true))
}
