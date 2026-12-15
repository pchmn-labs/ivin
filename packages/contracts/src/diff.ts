export interface DiffSideLine {
  readonly kind: "added" | "deleted" | "removed" | "context"
  readonly text: string
}

// The middle of `line` that differs from `other`, null when the two share nothing at their ends.
const changedPart = (line: string, other: string): readonly [number, number] | null => {
  let start = 0
  while (start < line.length && start < other.length && line[start] === other[start]) start++
  let end = 0
  while (
    end < line.length - start &&
    end < other.length - start &&
    line[line.length - 1 - end] === other[other.length - 1 - end]
  )
    end++
  if (start + end === 0 || start === line.length - end) return null
  return [start, line.length - end]
}

const isRemoved = (line: DiffSideLine | undefined) =>
  line?.kind === "deleted" || line?.kind === "removed"

// For each line, the part that differs from the line it replaces or is replaced by: a run of
// removed lines pairs with the run of added lines after it, line by line.
export const changedParts = (
  lines: ReadonlyArray<DiffSideLine>,
): Array<readonly [number, number] | null> => {
  const parts: Array<readonly [number, number] | null> = lines.map(() => null)
  for (let index = 0; index < lines.length;) {
    if (!isRemoved(lines[index])) {
      index++
      continue
    }
    const removedStart = index
    while (isRemoved(lines[index])) index++
    const addedStart = index
    while (lines[index]?.kind === "added") index++
    const pairs = Math.min(addedStart - removedStart, index - addedStart)
    for (let pair = 0; pair < pairs; pair++) {
      const removed = lines[removedStart + pair]!.text
      const added = lines[addedStart + pair]!.text
      parts[removedStart + pair] = changedPart(removed, added)
      parts[addedStart + pair] = changedPart(added, removed)
    }
  }
  return parts
}
