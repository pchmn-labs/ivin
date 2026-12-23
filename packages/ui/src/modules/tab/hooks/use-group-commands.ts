import { useAtomValue } from "@effect/atom-react"
import { groupOfKey } from "@ivin/contracts/tab-groups"
import { useCommandHandler } from "../../command/hooks/use-command-handler.ts"
import { tabsOf } from "../atoms/list-tabs.ts"
import { selectedTabKey } from "../rules/selected-tab.ts"
import { otherGroups, useGroupActions } from "./use-group-actions.ts"
import { useTabSelection } from "./use-tab-selection.ts"

// The menu of the shown tab, or of the tabs selected together with it.
const openSelectedTabMenu = () => {
  const tab = document.querySelector('.iv-tab[data-look="bar"][data-selected]')
  if (tab === null) return
  const { left, bottom } = tab.getBoundingClientRect()
  tab.dispatchEvent(
    new MouseEvent("contextmenu", {
      bubbles: true,
      cancelable: true,
      clientX: left,
      clientY: bottom,
    }),
  )
}

// The group commands, for the shown tab, with those selected together with it, and for its group.
export function useGroupCommands(projectPath: string) {
  const bar = useAtomValue(tabsOf(projectPath).value)
  const actions = useGroupActions(projectPath, "bar")
  const key = selectedTabKey(bar)
  const group = key === null ? undefined : groupOfKey(bar.groups, key)
  const together = useTabSelection(projectPath).keys
  const keys = together.length > 0 ? together : key === null ? [] : [key]
  const others = otherGroups(bar.groups, keys)
  const inGroup = group !== undefined
  useCommandHandler("tab.showMenu", openSelectedTabMenu, keys.length > 0)
  useCommandHandler("tab.newGroup", () => actions.createWith(keys), keys.length > 0)
  useCommandHandler(
    "tab.moveToGroup",
    openSelectedTabMenu,
    keys.length > 0 && others.length > 0,
    () =>
      keys.length === 0 || others.length === 0
        ? null
        : {
            placeholder: keys.length === 1 ? "Move the tab to" : `Move ${keys.length} tabs to`,
            items: others.map(({ id, name }) => ({ id, label: name })),
            pick: (id) => actions.putTabs(keys, id),
          },
  )
  useCommandHandler(
    "tab.leaveGroup",
    () => actions.putTabs(keys, null),
    keys.some((each) => groupOfKey(bar.groups, each) !== undefined),
  )
  useCommandHandler("tab.newInGroup", () => group && actions.startSessionIn(group), inGroup)
  useCommandHandler(
    "tab.toggleGroup",
    () => group && actions.fold(group.id, !group.folded),
    inGroup,
  )
  useCommandHandler("tab.renameGroup", () => group && actions.rename(group.id), inGroup)
  useCommandHandler("tab.ungroup", () => group && actions.ungroup(group.id), inGroup)
  useCommandHandler("tab.closeGroup", () => group && actions.close(group.id), inGroup)
}
