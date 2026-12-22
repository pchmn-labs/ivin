import type { GithubState } from "./state.ts"

// `account` is its `GH_TOKEN`, "" for gh's active account. Null when it may read GitHub now.
export const pauseOf = ({ pausedUntil }: GithubState, account: string): number | null => {
  const until = pausedUntil.get(account) ?? 0
  return Date.now() < until ? until : null
}

const activeToken = async ({ ctx }: GithubState): Promise<string | null> => {
  try {
    const result = await ctx.exec("gh", ["auth", "token", "--hostname", "github.com"])
    return result.exitCode === 0 && result.stdout.trim() !== "" ? result.stdout.trim() : null
  } catch {
    return null
  }
}

export const pauseAccount = async (github: GithubState, account: string, until: number) => {
  const pause = (key: string) =>
    github.pausedUntil.set(key, Math.max(until, github.pausedUntil.get(key) ?? 0))
  pause(account)
  // A project may name the account that is also gh's active one: both share its points.
  const active = await activeToken(github)
  if (active === null) return
  if (account === "") pause(active)
  else if (account === active) pause("")
}
