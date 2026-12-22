import { HOST_SLOT_PREFIXES } from "@ivin/contracts/plugin"

interface Placed {
  readonly id: string
  readonly slot: string
  readonly order: number
  readonly replaces: string | undefined
  readonly tool: string | undefined
}

export const isHostSlot = (slot: string) =>
  (HOST_SLOT_PREFIXES as ReadonlyArray<string>).includes(slot.split(".")[0]!)

// A plugin's slot shows its contributions only while the plugin that declares it is active.
export const isOpenSlot = (slot: string, declared: ReadonlySet<string>) =>
  isHostSlot(slot) || declared.has(slot)

// The slot a contribution names that no active plugin can declare: the plugin its name starts
// with is active and does not declare it, or the name starts with no plugin's id. Null otherwise.
export const undeclaredSlot = (
  slot: string,
  declared: ReadonlySet<string>,
  activePlugins: ReadonlySet<string>,
): string | null => {
  if (isOpenSlot(slot, declared)) return null
  const dot = slot.indexOf(".")
  if (dot > 0 && !activePlugins.has(slot.slice(0, dot))) return null
  return slot
}

export const visibleContributions = <T extends Placed>(
  all: ReadonlyArray<T>,
  slot: string,
  tool?: string,
): ReadonlyArray<T> => {
  const matching = all
    .filter((c) => c.slot === slot && (c.tool === undefined || c.tool === tool))
    .toSorted((a, b) => a.order - b.order)

  const shown = new Map<string, boolean>()
  const isShown = (c: T): boolean => {
    const known = shown.get(c.id)
    if (known !== undefined) return known
    // Provisional answer that breaks a replace cycle.
    shown.set(c.id, true)
    const result = !matching.some((other) => other.replaces === c.id && isShown(other))
    shown.set(c.id, result)
    return result
  }
  return matching.filter(isShown)
}
