import type { TextRange } from "@ivin/plugin-api/ui"

export interface Box {
  readonly left: number
  readonly top: number
  readonly width: number
  readonly height: number
}

interface Rect {
  readonly left: number
  readonly right: number
  readonly top: number
  readonly bottom: number
}

export const LINE_BOX_HEIGHT = 18

// A quote's text has line breaks the drawn text lacks, and lacks the labels of the tiles it crosses.
const holdsInOrder = (drawn: string, text: string) => {
  let at = 0
  for (const char of text.replace(/\s+/g, "")) {
    at = drawn.indexOf(char, at) + char.length
    if (at < char.length) return false
  }
  return true
}

// The range's offsets when its text is still there, else the nearest place its text is; null once it is gone.
export const locateRange = (
  text: string,
  range: TextRange,
): { readonly start: number; readonly end: number } | null => {
  if (range.text.trim() === "") return null
  if (range.end <= text.length && holdsInOrder(text.slice(range.start, range.end), range.text))
    return { start: range.start, end: range.end }
  let best: number | null = null
  for (let at = text.indexOf(range.text); at !== -1; at = text.indexOf(range.text, at + 1))
    if (best === null || Math.abs(at - range.start) < Math.abs(best - range.start)) best = at
  return best === null ? null : { start: best, end: best + range.text.length }
}

// One box per line, as tall whatever the text's size: rects whose middles share a line merge.
export const lineBoxes = (rects: ReadonlyArray<Rect>, height = LINE_BOX_HEIGHT): Box[] => {
  const lines: Array<{ left: number; right: number; middle: number }> = []
  for (const rect of rects) {
    if (rect.right - rect.left < 1) continue
    const middle = (rect.top + rect.bottom) / 2
    const line = lines.find((l) => Math.abs(l.middle - middle) < height / 2)
    if (line) {
      line.left = Math.min(line.left, rect.left)
      line.right = Math.max(line.right, rect.right)
    } else lines.push({ left: rect.left, right: rect.right, middle })
  }
  return lines
    .toSorted((a, b) => a.middle - b.middle)
    .map((line) => ({
      left: line.left,
      top: Math.round(line.middle - height / 2),
      width: line.right - line.left,
      height,
    }))
}

// The space between two consecutive line boxes of one range, so the pointer crossing it stays on the range.
export const gapBetween = (above: Box, below: Box): Box | null => {
  const top = above.top + above.height
  if (below.top <= top) return null
  const left = Math.min(above.left, below.left)
  const right = Math.max(above.left + above.width, below.left + below.width)
  return { left, top, width: right - left, height: below.top - top }
}
