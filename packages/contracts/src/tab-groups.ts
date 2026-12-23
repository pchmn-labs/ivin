import { Schema } from "effect"

export const TAB_GROUP_COLORS = ["blue", "purple", "teal", "green", "brown"] as const
export const TabGroupColor = Schema.Literals(TAB_GROUP_COLORS)
export type TabGroupColor = typeof TabGroupColor.Type

// `keys` are the `tabKey`s of its tabs, at least one, side by side in the bar and in its order.
export const TabGroup = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  color: TabGroupColor,
  folded: Schema.Boolean,
  keys: Schema.Array(Schema.String),
})
export type TabGroup = typeof TabGroup.Type

// A project's bar: every tab's `tabKey` in order, and its groups.
export interface GroupedKeys {
  readonly keys: ReadonlyArray<string>
  readonly groups: ReadonlyArray<TabGroup>
}

export const groupOfKey = (groups: ReadonlyArray<TabGroup>, key: string) =>
  groups.find((group) => group.keys.includes(key))

// Brings each group's tabs side by side where its first one stands, and drops a group with no tab.
export const gatherGroups = ({ keys, groups }: GroupedKeys): GroupedKeys => {
  const membersOf = (group: TabGroup) => keys.filter((key) => group.keys.includes(key))
  const gathered = groups.map((group) => ({ ...group, keys: membersOf(group) }))
  const order = keys.flatMap((key) => {
    const group = groupOfKey(gathered, key)
    if (group === undefined) return [key]
    return group.keys[0] === key ? group.keys : []
  })
  return {
    keys: order,
    groups: gathered
      .filter((group) => group.keys.length > 0)
      .toSorted((a, b) => order.indexOf(a.keys[0]!) - order.indexOf(b.keys[0]!)),
  }
}

// `null` takes the tabs out of their groups. Without `order`, the tabs that join a group go at its end.
export const putInGroup = (
  bar: GroupedKeys,
  moved: ReadonlyArray<string>,
  groupId: string | null,
  order?: ReadonlyArray<string>,
): GroupedKeys => {
  const target = bar.groups.find((group) => group.id === groupId)
  const stays = (key: string) => order === undefined && target?.keys.includes(key) === true
  const joining = bar.keys.filter((key) => moved.includes(key) && !stays(key))
  if (joining.length === 0 || (groupId !== null && target === undefined)) return bar
  const last = target?.keys.at(-1)
  const keys =
    order ??
    (last === undefined
      ? bar.keys
      : bar.keys.flatMap((key) =>
          joining.includes(key) ? [] : key === last ? [key, ...joining] : [key],
        ))
  const groups = bar.groups.map((group) => {
    const rest = group.keys.filter((key) => !joining.includes(key))
    return { ...group, keys: group.id === groupId ? [...rest, ...joining] : rest }
  })
  return gatherGroups({ keys, groups })
}

// The group stands where the first of its tabs stood.
export const withNewGroup = (
  bar: GroupedKeys,
  keys: ReadonlyArray<string>,
  { id, name }: { readonly id: string; readonly name: string },
): GroupedKeys => {
  if (!keys.some((key) => bar.keys.includes(key))) return bar
  const free = TAB_GROUP_COLORS.find((color) => bar.groups.every((group) => group.color !== color))
  const color = free ?? TAB_GROUP_COLORS[bar.groups.length % TAB_GROUP_COLORS.length]!
  const created = { id, name, color, folded: false, keys: [] }
  return putInGroup({ ...bar, groups: [...bar.groups, created] }, keys, id)
}

export interface TabGroupChange {
  readonly name?: string | undefined
  readonly color?: TabGroupColor | undefined
  readonly folded?: boolean | undefined
}

// A blank name keeps the current one.
export const withGroupChanged = (
  bar: GroupedKeys,
  groupId: string,
  { name, color, folded }: TabGroupChange,
): GroupedKeys => ({
  ...bar,
  groups: bar.groups.map((group) =>
    group.id === groupId
      ? {
          ...group,
          name: name?.trim() || group.name,
          color: color ?? group.color,
          folded: folded ?? group.folded,
        }
      : group,
  ),
})

export const withoutGroup = (bar: GroupedKeys, groupId: string): GroupedKeys => ({
  ...bar,
  groups: bar.groups.filter((group) => group.id !== groupId),
})
