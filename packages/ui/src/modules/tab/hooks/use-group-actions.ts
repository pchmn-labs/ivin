import { RegistryContext, useAtomSet, useAtomValue } from "@effect/atom-react"
import { groupOfKey, type TabGroup, type TabGroupColor } from "@ivin/contracts/tab-groups"
import type { MenuItem } from "@ivin/plugin-api/ui"
import { Exit } from "effect"
import { useContext } from "react"
import { useStartSession } from "../../session/hooks/use-start-session.ts"
import { tabsOf } from "../atoms/list-tabs.ts"
import { renamingGroupAtom, type GroupPlace } from "../atoms/renaming-group.ts"
import {
  changeGroupAtom,
  createGroupAtom,
  setTabGroupAtom,
  ungroupAtom,
} from "../atoms/tab-groups.ts"
import { useRequestCloseGroup } from "./use-close-group.ts"

export function useGroupActions(projectPath: string, place: GroupPlace) {
  const registry = useContext(RegistryContext)
  const create = useAtomSet(createGroupAtom, { mode: "promiseExit" })
  const change = useAtomSet(changeGroupAtom)
  const setGroup = useAtomSet(setTabGroupAtom)
  const ungroup = useAtomSet(ungroupAtom)
  const close = useRequestCloseGroup(projectPath)
  const startSession = useStartSession()
  const rename = (groupId: string) => registry.set(renamingGroupAtom, { groupId, place })
  const fold = (groupId: string, folded: boolean) => change({ projectPath, groupId, folded })
  return {
    fold,
    rename,
    setName: (groupId: string, name: string) => change({ projectPath, groupId, name }),
    setColor: (groupId: string, color: TabGroupColor) => change({ projectPath, groupId, color }),
    ungroup: (groupId: string) => ungroup({ projectPath, groupId }),
    close: (groupId: string) => void close(groupId),
    putTabs: (keys: ReadonlyArray<string>, groupId: string | null) =>
      setGroup({ projectPath, keys, groupId }),
    // Its name is typed right away.
    createWith: async (keys: ReadonlyArray<string>) => {
      const exit = await create({ projectPath, keys })
      if (Exit.isSuccess(exit) && exit.value !== null) rename(exit.value.id)
    },
    startSessionIn: ({ id, folded }: Pick<TabGroup, "id" | "folded">) => {
      if (folded) fold(id, false)
      void startSession(projectPath, { groupId: id })
    },
  }
}

// The groups these tabs can move to: a group that holds them all is left out.
export const otherGroups = (groups: ReadonlyArray<TabGroup>, keys: ReadonlyArray<string>) =>
  groups.filter((group) => !keys.every((key) => group.keys.includes(key)))

// `keys` are the tabs' `tabKey`s.
export function useTabGroupItems(
  projectPath: string,
  keys: ReadonlyArray<string>,
  place: GroupPlace,
): ReadonlyArray<MenuItem> {
  const { groups } = useAtomValue(tabsOf(projectPath).value)
  const actions = useGroupActions(projectPath, place)
  const others = otherGroups(groups, keys)
  return [
    {
      label: keys.length === 1 ? "New group with this tab" : `New group with ${keys.length} tabs`,
      onSelect: () => void actions.createWith(keys),
    },
    ...(keys.some((key) => groupOfKey(groups, key) !== undefined)
      ? [{ label: "Remove from group", onSelect: () => actions.putTabs(keys, null) }]
      : []),
    ...(others.length === 0
      ? []
      : [
          { heading: "Move to group" },
          ...others.map(({ id, name }) => ({
            label: name,
            onSelect: () => actions.putTabs(keys, id),
          })),
        ]),
  ]
}
