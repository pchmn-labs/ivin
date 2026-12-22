export interface Running {
  readonly id: string
  readonly shown: boolean
  readonly lastUsedAt: number
}

// The least recently used, among those with no view on screen when there are any.
export const evictionCandidate = <T extends Running>(running: readonly T[]): T | null => {
  const hidden = running.filter((server) => !server.shown)
  const pool = hidden.length > 0 ? hidden : running
  return pool.reduce<T | null>(
    (oldest, server) =>
      oldest === null || server.lastUsedAt < oldest.lastUsedAt ? server : oldest,
    null,
  )
}

// The servers with no view on screen to stop, least recently used first, until the rest fit in `budget`.
export const overBudget = (
  running: readonly (Running & { readonly kilobytes: number })[],
  budget: number,
): string[] => {
  let total = running.reduce((sum, server) => sum + server.kilobytes, 0)
  let pool = running.filter((server) => !server.shown)
  const victims: string[] = []
  while (total > budget) {
    const victim = evictionCandidate(pool)
    if (victim === null) break
    victims.push(victim.id)
    total -= victim.kilobytes
    pool = pool.filter((server) => server !== victim)
  }
  return victims
}
