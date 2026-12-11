const ORIGIN = "origin/"

type Listed = {
  readonly base: string
  readonly automatic: { readonly base: string | null; readonly pullRequest?: string }
  readonly replaced?: { readonly base: string; readonly reason: "missing" | "unrelated" }
}

export const isLocalBase = (base: string) => !base.startsWith(ORIGIN)

// Several repositories' bases come joined by " and ".
export const shownBase = (base: string) =>
  base
    .split(" and ")
    .map((name) => (name.startsWith(ORIGIN) ? name.slice(ORIGIN.length) : name))
    .join(" and ")

export const pullRequestNumber = (url: string | undefined) =>
  url === undefined ? null : (/\/(\d+)\/?$/.exec(url)?.[1] ?? null)

export const automaticLabel = (pullRequest: string | undefined) => {
  if (pullRequest === undefined) return "Default branch"
  const number = pullRequestNumber(pullRequest)
  return number === null ? "Pull request target" : `PR #${number} target`
}

export const replacedMessage = ({ base, replaced }: Listed, picked: string | null) => {
  if (replaced === undefined) return null
  const name = shownBase(replaced.base)
  const instead = `Comparing with ${shownBase(base)}.`
  if (replaced.reason === "unrelated")
    return `${name} shares no commit with this branch. ${instead}`
  return replaced.base === picked
    ? `${name} is not in this clone. ${instead}`
    : `${name}, the pull request's target, is not in this clone. ${instead}`
}
