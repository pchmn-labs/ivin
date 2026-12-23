import { insertAfter } from "./insert-after.ts"

// Right after the parent's tab and the tabs of its descendants that follow it without a gap.
export const insertAfterFamily = (
  order: readonly string[],
  id: string,
  parentId: string,
  descendants: ReadonlySet<string>,
): string[] => {
  const rest = order.filter((other) => other !== id)
  let last = rest.indexOf(parentId)
  if (last < 0) return [...rest, id]
  while (descendants.has(rest[last + 1] ?? "")) last += 1
  return insertAfter(rest, id, rest[last]!)
}
