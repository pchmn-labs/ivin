import { useAtomSet, useAtomValue } from "@effect/atom-react"
import { groupOfKey } from "@ivin/contracts/tab-groups"
import {
  tabSegments,
  type ReorderItem,
  type ReorderPlacement,
  type Tab,
  type UiHost,
} from "@ivin/plugin-api/ui"
import { useDragReorder } from "../../../core/components/drag-reorder/drag-reorder.ts"
import { tabsOf } from "../atoms/list-tabs.ts"
import { reorderTabsAtom } from "../atoms/reorder-tabs.ts"
import { setTabGroupAtom } from "../atoms/tab-groups.ts"
import { apiTabKey } from "../rules/api-tab.ts"
import { groupedKeysOf } from "../rules/grouped-bar.ts"
import { landingOf, moveGroup, type Landing } from "../rules/move-in-groups.ts"

const NAME = "group name\n"
const nameKey = (groupId: string) => `${NAME}${groupId}`

const both =
  (a: ReorderItem["ref"], b: ReorderItem["ref"]): ReorderItem["ref"] =>
  (element) => {
    const detach = [a(element), b(element)]
    return () => detach.forEach((each) => each())
  }

// Puts a tab where it was dropped, in or out of a group.
export function useLandTab(projectPath: string) {
  const bar = groupedKeysOf(useAtomValue(tabsOf(projectPath).value))
  const reorder = useAtomSet(reorderTabsAtom)
  const setGroup = useAtomSet(setTabGroupAtom)
  return (key: string, { keys, groupId }: Landing) => {
    if ((groupOfKey(bar.groups, key)?.id ?? null) !== groupId)
      return setGroup({ projectPath, key, groupId, keys })
    if (keys.some((each, index) => each !== bar.keys[index])) reorder({ projectPath, keys })
  }
}

// Two drags over the same tabs: a tab's moves among the tabs and the group names, which say what it joins;
// a group's moves among the whole groups and the tabs outside any.
export const useTabsReorderIn = (
  projectPath: string,
  { axis, tabs, foldedTabs }: Parameters<UiHost["useTabsReorder"]>[0],
): ReturnType<UiHost["useTabsReorder"]> => {
  const { value, apiGroups } = tabsOf(projectPath)
  const bar = groupedKeysOf(useAtomValue(value))
  const segments = tabSegments(tabs, useAtomValue(apiGroups))
  const land = useLandTab(projectPath)
  const reorder = useAtomSet(reorderTabsAtom)
  const draws = (groupId: string) =>
    foldedTabs || bar.groups.find(({ id }) => id === groupId)?.folded === false

  const tabDrag = useDragReorder({
    axis,
    keys: segments.flatMap((segment) =>
      "tab" in segment
        ? [apiTabKey(segment.tab)]
        : [
            nameKey(segment.group.id),
            ...(draws(segment.group.id) ? segment.tabs.map(apiTabKey) : []),
          ],
    ),
    onMove: (moved, target, placement) => {
      const groupName = target.startsWith(NAME) ? target.slice(NAME.length) : null
      const at = groupName === null ? { tab: target } : { groupName }
      land(moved, landingOf(bar, moved, at, placement, groupName !== null && draws(groupName)))
    },
  })
  const groupDrag = useDragReorder({
    axis,
    keys: segments.map((segment) => ("tab" in segment ? apiTabKey(segment.tab) : segment.group.id)),
    onMove: (moved, target, placement: ReorderPlacement) =>
      reorder({ projectPath, keys: moveGroup(bar, moved, target, placement) }),
  })
  return {
    tab: (tab: Tab) => {
      const key = apiTabKey(tab)
      const item = tabDrag.item(key)
      return groupOfKey(bar.groups, key) === undefined
        ? { ...item, ref: both(item.ref, groupDrag.item(key).ref) }
        : item
    },
    group: ({ id }) => {
      const frame = groupDrag.item(id)
      return {
        frame: { ...frame, onPointerDown: () => {} },
        name: { ...tabDrag.item(nameKey(id)), onPointerDown: frame.onPointerDown },
      }
    },
  }
}
