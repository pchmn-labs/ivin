// Values close to the wanted ones, each at least `gaps[i]` after the one before it, inside [min, max] when they fit.
export const spread = (
  wanted: ReadonlyArray<number>,
  gaps: ReadonlyArray<number>,
  [min, max]: readonly [number, number] = [-Infinity, Infinity],
): ReadonlyArray<number> => {
  const offsets = wanted.map((_, i) => gaps.slice(0, i).reduce((sum, gap) => sum + gap, 0))
  const blocks: Array<{ sum: number; count: number }> = []
  wanted.forEach((value, i) => {
    blocks.push({ sum: value - offsets[i]!, count: 1 })
    while (blocks.length > 1) {
      const [before, last] = blocks.slice(-2) as [(typeof blocks)[0], (typeof blocks)[0]]
      if (before.sum / before.count <= last.sum / last.count) break
      blocks.splice(-2, 2, { sum: before.sum + last.sum, count: before.count + last.count })
    }
  })
  const total = offsets.at(-1) ?? 0
  const clamp = (value: number) => Math.max(Math.min(value, max - total), min)
  return blocks
    .flatMap(({ sum, count }) => Array.from({ length: count }, () => clamp(sum / count)))
    .map((value, i) => value + offsets[i]!)
}
