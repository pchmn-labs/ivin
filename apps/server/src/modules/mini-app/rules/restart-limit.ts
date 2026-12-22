const MAX_RESTARTS = 3
const WINDOW_MS = 5 * 60_000

export const recentExits = (exits: ReadonlyArray<number>, now: number) =>
  exits.filter((at) => now - at < WINDOW_MS)

// The exit just recorded in `exits` is the one that decides: the fourth within the window gives up.
export const hasGivenUp = (exits: ReadonlyArray<number>, now: number) =>
  recentExits(exits, now).length > MAX_RESTARTS
