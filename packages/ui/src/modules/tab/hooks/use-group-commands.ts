import { useAtomValue } from "@effect/atom-react"
import { groupOfKey } from "@ivin/contracts/tab-groups"
import { useCommandHandler } from "../../command/hooks/use-command-handler.ts"
import { tabsOf } from "../atoms/list-tabs.ts"
import { selectedTabKey } from "../rules/selected-tab.ts"
import { useGroupActions } from "./use-group-actions.ts"

// The tab's menu, which holds its groups, for a key bound to the command: the palette lists them itself.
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

// The group commands, for the selected tab and its group.
export function useGroupCommands(projectPath: string) {
  const bar = useAtomValue(tabsOf(projectPath).value)
  const actions = useGroupActions(projectPath, "bar")
  const key = selectedTabKey(bar)
  const group = key === null ? undefined : groupOfKey(bar.groups, key)
  const others = bar.groups.filter((each) => each !== group)
  const inGroup = group !== undefined
  useCommandHandler(
    "tab.newGroup",
    () => (key === null ? undefined : actions.createWith(key)),
    key !== null,
  )
  useCommandHandler("tab.moveToGroup", openSelectedTabMenu, key !== null && others.length > 0, () =>
    key === null || others.length === 0
      ? null
      : {
          placeholder: "Move the tab to",
          items: others.map(({ id, name }) => ({ id, label: name })),
          pick: (id) => actions.putTab(key, id),
        },
  )
  useCommandHandler("tab.leaveGroup", () => key !== null && actions.putTab(key, null), inGroup)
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
