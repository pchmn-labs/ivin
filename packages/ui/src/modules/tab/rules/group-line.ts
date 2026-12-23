import type { TabGroup } from "@ivin/contracts/tab-groups"
import type { Arrangement } from "../../../core/components/drag-reorder/drag-reorder.ts"

export interface LineShift {
  readonly start: number
  readonly end: number
}

// How far each end of a group's line moves to run from its name to its last tab, the dragged one
// included where dropping it would leave it in the group.
export const groupLineShift = (
  { order, spans, offsets, moved }: Omit<Arrangement, "elements" | "to">,
  nameKey: string,
  group: Pick<TabGroup, "id" | "keys">,
  landsIn: string | null,
): LineShift => {
  const endOf = (key: string, shifted: boolean) => {
    const index = order.indexOf(key)
    const span = spans[index]
    return span === undefined ? -Infinity : span.start + span.size + (shifted ? offsets[index]! : 0)
  }
  const rest = group.keys.filter((key) => key !== moved)
  const kept = landsIn === group.id ? [...rest, moved] : rest
  const before = Math.max(...[nameKey, ...group.keys].map((key) => endOf(key, false)))
  const after = Math.max(...[nameKey, ...kept].map((key) => endOf(key, true)))
  return { start: offsets[order.indexOf(nameKey)] ?? 0, end: after - before }
}
