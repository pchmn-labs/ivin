import {
  gatherGroups,
  groupOfKey,
  putInGroup,
  withNewGroup,
  type GroupedKeys,
} from "@ivin/contracts/tab-groups"
import { insertAfterFamily } from "./insert-after-family.ts"

export interface TabFamily {
  readonly parentId: string
  readonly parentTitle: string
  readonly descendants: ReadonlySet<string>
}

// In its parent's group. A parent outside any group gets one named after it, unless `newGroupId` is null.
export const placeChild = (
  bar: GroupedKeys,
  childId: string,
  { parentId, parentTitle, descendants }: TabFamily,
  newGroupId: string | null,
): GroupedKeys => {
  const grouped =
    newGroupId === null || groupOfKey(bar.groups, parentId) !== undefined
      ? bar
      : withNewGroup(bar, [parentId], { id: newGroupId, name: parentTitle })
  const group = groupOfKey(grouped.groups, parentId)
  const near =
    group === undefined ? descendants : new Set(group.keys.filter((key) => descendants.has(key)))
  const keys = insertAfterFamily(grouped.keys, childId, parentId, near)
  return group === undefined
    ? gatherGroups({ ...grouped, keys })
    : putInGroup(grouped, [childId], group.id, keys)
}
