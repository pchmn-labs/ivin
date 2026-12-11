import type { CommittedChangeList } from "@ivin/contracts/file"

const ORIGIN = "origin/"

type Listed = Pick<
  Extract<CommittedChangeList, { kind: "listed" }>,
  "base" | "automatic" | "replaced"
>

// Several repositories' bases come joined by " and ".
export const isLocalBase = (base: string) =>
  base.split(" and ").every((name) => !name.startsWith(ORIGIN))

type Listing = Listed | { readonly kind: "no_origin" | "no_default_branch" | "no_merge_base" }

export const listedOf = (listing: Listing): Listed | null => ("base" in listing ? listing : null)

// The pull request's target the clone lacks, when the automatic base stands in for it.
export const missingTarget = ({ replaced }: Listed, picked: string | null) =>
  replaced !== undefined && replaced.base !== picked && replaced.reason === "missing"
    ? replaced.base
    : null

const LOCAL = "refs/heads/"

// A picked local branch is `refs/heads/<name>`, so it never reads as origin's branch of that name.
export const localBase = (name: string) => `${LOCAL}${name}`

export const shownBase = (base: string) =>
  base
    .split(" and ")
    .map((name) =>
      name.startsWith(ORIGIN)
        ? name.slice(ORIGIN.length)
        : name.startsWith(LOCAL)
          ? name.slice(LOCAL.length)
          : name,
    )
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

// A repository's path starts with its name; a working folder of one repository picks under "".
export const baseOfPath = (bases: Readonly<Record<string, string>>, path: string) =>
  bases[path.slice(0, path.indexOf("/"))] ?? bases[""] ?? null
