// The message asks fake-agent.cjs for a stream; both files know this format.
export interface Stream {
  readonly label: string
  readonly steps: number
  readonly deltas: number
  readonly paceMs: number
  // Names the file that holds the time to start, written once every session has its message.
  readonly id: number
}

export const streamMessage = ({ label, steps, deltas, paceMs, id }: Stream): string =>
  `stream ${label} ${steps} ${deltas} ${paceMs} ${id}`

export const streamEnd = (label: string, id: number): string => `BENCH DONE ${label} ${id}`

// Each part of a block and each tool result holds a word found nowhere else. ivin stores finished blocks, not deltas.
export const missingParts = (
  { steps, deltas, id, label }: Stream,
  stored: string,
): ReadonlyArray<string> => {
  const found = new Set(stored.match(/\b[wr]\d+-\d+(?:-\d+)?\b/g))
  const missing: string[] = []
  for (let step = 0; step < steps; step++) {
    for (let delta = 0; delta < deltas; delta++) {
      const word = `w${id}-${step}-${delta}`
      if (!found.has(word)) missing.push(word)
    }
    if (!found.has(`r${id}-${step}`)) missing.push(`r${id}-${step}`)
  }
  if (!stored.includes(streamEnd(label, id))) missing.push(streamEnd(label, id))
  return missing
}
