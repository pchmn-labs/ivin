const MAX_EXITS = 3
const WINDOW_MS = 5 * 60_000

export const recentExits = (exits: readonly number[], now: number) =>
  exits.filter((at) => now - at < WINDOW_MS)

export const hasGivenUp = (exits: readonly number[], now: number) =>
  recentExits(exits, now).length >= MAX_EXITS
