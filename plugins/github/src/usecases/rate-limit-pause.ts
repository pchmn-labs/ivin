import type { GithubState } from "./state.ts"

// `token` is the one the query runs with. Null when its account may read GitHub now.
export const pauseOf = ({ pausedUntil }: GithubState, token: string): number | null => {
  const until = pausedUntil.get(token) ?? 0
  return Date.now() < until ? until : null
}

export const pauseAccount = ({ pausedUntil }: GithubState, token: string, until: number) => {
  pausedUntil.set(token, Math.max(until, pausedUntil.get(token) ?? 0))
}
