import { withAttachedFileLabels } from "@ivin/contracts/attached-file"
import { withBlockLabels } from "@ivin/contracts/message-block"
import type { TranscriptItem, UserMessageEntry } from "@ivin/contracts/transcript"
import { withoutImageMarkers } from "./message-parts.ts"

// The server's list, as of when the transcript opened, then the loaded items, which hold every later change.
export const messageMarks = (
  listed: ReadonlyArray<UserMessageEntry>,
  loaded: ReadonlyArray<TranscriptItem>,
): ReadonlyArray<UserMessageEntry> => {
  const firstLoaded = loaded[0]?.position ?? Number.POSITIVE_INFINITY
  const marks = listed.filter((entry) => entry.position < firstLoaded)
  for (const item of loaded) {
    if (item.type !== "message" || item.parentToolCallId !== undefined) continue
    if (item.role === "user" && !item.steer)
      marks.push({
        id: item.id,
        position: item.position,
        text: withAttachedFileLabels(withBlockLabels(item.text)),
        lastAgentMessage: null,
      })
    else if (item.role === "assistant" && marks.length > 0)
      marks[marks.length - 1] = { ...marks.at(-1)!, lastAgentMessage: item.text }
  }
  return marks
}

const sameMark = (a: UserMessageEntry, b: UserMessageEntry) =>
  a.id === b.id &&
  a.position === b.position &&
  a.text === b.text &&
  a.lastAgentMessage === b.lastAgentMessage

// Keeps the previous marks, and the previous list, where nothing changed, so the column redraws only what did.
export const stableMarks = (
  previous: ReadonlyArray<UserMessageEntry>,
  next: ReadonlyArray<UserMessageEntry>,
): ReadonlyArray<UserMessageEntry> => {
  let changed = previous.length !== next.length
  const marks = next.map((mark, index) => {
    const before = previous[index]
    if (before && sameMark(before, mark)) return before
    changed = true
    return mark
  })
  return changed ? marks : previous
}

// The message whose turn holds row `index`; above the first loaded message, the one before it.
export const messageAtRow = (
  marks: ReadonlyArray<UserMessageEntry>,
  rowIds: ReadonlyArray<string>,
  index: number,
): string | undefined => {
  const at = new Map(marks.map((mark, order) => [mark.id, order]))
  for (let row = Math.min(index, rowIds.length - 1); row >= 0; row--)
    if (at.has(rowIds[row]!)) return rowIds[row]
  const firstLoaded = rowIds.find((id) => at.has(id))
  return marks[firstLoaded === undefined ? marks.length - 1 : at.get(firstLoaded)! - 1]?.id
}

// Below this gap between marks, neighbouring messages share one; keep in step with message-marks.css.
const MIN_PITCH = 6

export const markCount = (count: number, height: number) =>
  count * MIN_PITCH <= height ? count : Math.max(1, Math.floor(height / MIN_PITCH))

export const markOf = (index: number, count: number, marks: number) =>
  Math.floor((index * marks) / count)

// The message under a point `fraction` of the way down the column.
export const messageAt = (fraction: number, count: number) =>
  Math.max(0, Math.min(count - 1, Math.floor(fraction * count)))

export const plainText = (text: string) =>
  withoutImageMarkers(text)
    .replace(/^#+\s+/gm, "")
    .replace(/^`{3,}\w*$/gm, "")
    .replace(/\*\*|__|`/g, "")
    .replace(/\s+/g, " ")
    .trim()

// The turns holding these positions, by the id of the user message that starts each.
export const turnsHolding = (
  marks: ReadonlyArray<UserMessageEntry>,
  positions: ReadonlyArray<number>,
): ReadonlySet<string> => {
  const turns = new Set<string>()
  for (const position of positions) {
    let low = 0
    let high = marks.length
    while (low < high) {
      const middle = (low + high) >> 1
      if (marks[middle]!.position <= position) low = middle + 1
      else high = middle
    }
    const turn = marks[low - 1]
    if (turn !== undefined) turns.add(turn.id)
  }
  return turns
}
