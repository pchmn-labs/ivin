export interface Span {
  readonly start: number
  readonly size: number
}

const end = (span: Span) => span.start + span.size

export const clampOffset = (spans: ReadonlyArray<Span>, from: number, offset: number): number => {
  const dragged = spans[from]!
  const min = spans[0]!.start - dragged.start
  const max = end(spans.at(-1)!) - end(dragged)
  return Math.min(max, Math.max(min, offset))
}

// The index the dragged item takes: past every item whose middle its leading edge reached.
export const targetIndex = (spans: ReadonlyArray<Span>, from: number, offset: number): number => {
  const middleOf = (span: Span) => span.start + span.size / 2
  const dragged = spans[from]!
  // Its own middle would never reach a narrower item's at the end, where clampOffset stops it.
  const after = spans
    .slice(from + 1)
    .filter((span) => middleOf(span) <= end(dragged) + offset).length
  const before = spans
    .slice(0, from)
    .filter((span) => middleOf(span) >= dragged.start + offset).length
  return from + after - before
}

// How far each item moves for the dragged one to sit at `to`, the others closing the gap it left.
export const shifts = (spans: ReadonlyArray<Span>, from: number, to: number): number[] => {
  const dragged = spans[from]!
  const next = spans[from + 1] ?? spans[from - 1]
  const gap =
    next === undefined
      ? 0
      : next.start > dragged.start
        ? next.start - end(dragged)
        : dragged.start - end(next)
  const step = dragged.size + gap
  return spans.map((span, index) => {
    if (index === from) {
      if (to > from) return end(spans[to]!) - end(dragged)
      return spans[to]!.start - dragged.start
    }
    if (from < index && index <= to) return -step
    if (to <= index && index < from) return step
    return 0
  })
}
