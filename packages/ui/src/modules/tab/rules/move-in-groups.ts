import { gatherGroups, groupOfKey, type GroupedKeys } from "@ivin/contracts/tab-groups"
import type { ReorderPlacement } from "@ivin/plugin-api/ui"
import { moveTab } from "./reorder.ts"

const edgeOf = (keys: ReadonlyArray<string>, placement: ReorderPlacement) =>
  placement === "before" ? keys[0] : keys.at(-1)

// One place left or right: within its group, or past a whole group. Null when it cannot move.
export const moveBy = (
  { keys, groups }: GroupedKeys,
  moved: string,
  by: -1 | 1,
): ReadonlyArray<string> | null => {
  const at = keys.indexOf(moved)
  const neighbour = keys[at + by]
  if (at < 0 || neighbour === undefined) return null
  const own = groupOfKey(groups, moved)
  const next = groupOfKey(groups, neighbour)
  if (own !== undefined && next?.id !== own.id) return null
  const placement = by < 0 ? "before" : "after"
  const target = own === undefined && next !== undefined ? edgeOf(next.keys, placement) : neighbour
  return moveTab(keys, moved, target ?? neighbour, placement)
}

export type DropTarget = { readonly tab: string } | { readonly groupName: string }

export interface Landing {
  readonly keys: ReadonlyArray<string>
  readonly groupId: string | null
}

// Where a dragged tab lands: dropped beside a tab, it joins that tab's group; dropped after a group's
// name, it goes first in the group, or past it when its tabs are not drawn.
export const landingOf = (
  { keys, groups }: GroupedKeys,
  moved: string,
  target: DropTarget,
  placement: ReorderPlacement,
  drawsTabs: boolean,
): Landing => {
  if ("tab" in target)
    return {
      keys: moveTab(keys, moved, target.tab, placement),
      groupId: groupOfKey(groups, target.tab)?.id ?? null,
    }
  const group = groups.find(({ id }) => id === target.groupName)
  const others = group?.keys.filter((key) => key !== moved) ?? []
  const joins = placement === "after" && drawsTabs
  const beside = joins ? "before" : placement
  const edge = edgeOf(others, beside)
  return {
    keys: edge === undefined ? keys : moveTab(keys, moved, edge, beside),
    groupId: joins ? target.groupName : null,
  }
}

// `target` is the `tabKey` of a tab outside any group, or another group's id.
export const moveGroup = (
  bar: GroupedKeys,
  groupId: string,
  target: string,
  placement: ReorderPlacement,
): ReadonlyArray<string> => {
  const moved = bar.groups.find(({ id }) => id === groupId)
  const beside = bar.groups.find(({ id }) => id === target)
  const edge = beside === undefined ? target : edgeOf(beside.keys, placement)
  if (moved === undefined || edge === undefined || moved.keys.includes(edge)) return bar.keys
  const rest = bar.keys.filter((key) => !moved.keys.includes(key))
  const at = rest.indexOf(edge) + (placement === "after" ? 1 : 0)
  const keys = [...rest.slice(0, at), ...moved.keys, ...rest.slice(at)]
  return gatherGroups({ ...bar, keys }).keys
}
