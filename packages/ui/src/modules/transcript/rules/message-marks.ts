import { withPastedLabels } from "@ivin/contracts/pasted-text"
import type { TranscriptItem, UserMessageEntry } from "@ivin/contracts/transcript"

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
        text: withPastedLabels(item.text),
        answer: null,
      })
    else if (item.role === "assistant" && marks.length > 0)
      marks[marks.length - 1] = { ...marks.at(-1)!, answer: item.text }
  }
  return marks
}

const sameMark = (a: UserMessageEntry, b: UserMessageEntry) =>
  a.id === b.id && a.position === b.position && a.text === b.text && a.answer === b.answer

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

// The mark of the turn that holds row `index`; above the first loaded message, the last mark before the loaded items.
export const markAtRow = (
  marks: ReadonlyArray<UserMessageEntry>,
  rowIds: ReadonlyArray<string>,
  index: number,
  firstLoadedPosition: number,
): string | undefined => {
  const ids = new Set(marks.map((mark) => mark.id))
  for (let at = Math.min(index, rowIds.length - 1); at >= 0; at--)
    if (ids.has(rowIds[at]!)) return rowIds[at]
  return marks.findLast((mark) => mark.position < firstLoadedPosition)?.id
}
