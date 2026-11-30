export interface Running {
  readonly id: string
  readonly shown: boolean
  readonly lastUsedAt: number
}

// The least recently used, among those with no view on screen when there are any.
export const evictionCandidate = (running: readonly Running[]): Running | null => {
  const hidden = running.filter((server) => !server.shown)
  const pool = hidden.length > 0 ? hidden : running
  return pool.reduce<Running | null>(
    (oldest, server) =>
      oldest === null || server.lastUsedAt < oldest.lastUsedAt ? server : oldest,
    null,
  )
}
