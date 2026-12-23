import { RegistryContext, useAtomValue } from "@effect/atom-react"
import { tabKey } from "@ivin/contracts/tab"
import type { MenuItem } from "@ivin/plugin-api/ui"
import { useContext } from "react"
import { sessionsOf } from "../../session/atoms/list-sessions.ts"
import { useRequestOnSelectedSessions } from "../../session/hooks/use-session-actions.ts"
import type { ActionOnAll } from "../../session/rules/session-confirmation.ts"
import { tabsOf } from "../atoms/list-tabs.ts"
import type { GroupPlace } from "../atoms/renaming-group.ts"
import { selectedTabKey } from "../rules/selected-tab.ts"
import { useRequestCloseTabs } from "./use-close-group.ts"
import { useCloseWithoutAsking } from "./use-close-without-asking.ts"
import { useTabGroupItems } from "./use-group-actions.ts"

// The menu of several tabs selected together; `keys` are their `tabKey`s.
export function useSelectionMenu(
  projectPath: string,
  keys: ReadonlyArray<string>,
  place: GroupPlace,
): ReadonlyArray<MenuItem> {
  const registry = useContext(RegistryContext)
  const bar = useAtomValue(tabsOf(projectPath).value)
  const groupItems = useTabGroupItems(projectPath, keys, place)
  const requestOnSessions = useRequestOnSelectedSessions()
  const requestClose = useRequestCloseTabs(projectPath)
  const closeWithoutAsking = useCloseWithoutAsking(projectPath)
  if (keys.length === 0) return []
  const selected = bar.tabs.filter((tab) => keys.includes(tabKey(tab)))
  const others = bar.tabs.filter((tab) => !keys.includes(tabKey(tab)))
  const count = keys.length
  const onSessions = (action: ActionOnAll) => {
    // The shown one last, so the window does not show each of the others in turn.
    const shown = selectedTabKey(bar)
    const ids = keys.toSorted((a, b) => Number(a === shown) - Number(b === shown))
    const { item } = sessionsOf(projectPath)
    requestOnSessions(
      action,
      ids.flatMap((id) => registry.get(item(id)) ?? []),
    )
  }
  return [
    ...groupItems,
    "separator",
    ...(selected.every((tab) => tab.kind === "session")
      ? ([
          { label: `Archive ${count} sessions`, onSelect: () => onSessions("archiveAll") },
          {
            label: `Delete ${count} sessions…`,
            danger: true,
            onSelect: () => onSessions("deleteAll"),
          },
          "separator",
        ] as const)
      : []),
    { label: `Close ${count} tabs`, onSelect: () => void requestClose({ count }, selected) },
    ...(others.length === 0
      ? []
      : [{ label: "Close other tabs", onSelect: () => void closeWithoutAsking(others) }]),
  ]
}
