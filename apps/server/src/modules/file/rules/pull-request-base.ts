import { forgeUrlOf } from "@ivin/contracts/annotation"

export interface PullRequest {
  readonly url: string
  readonly state?: string
  readonly base?: string
  readonly head?: string
  readonly relation?: string
}

// A pull request only cited in the session may come from another repository's same-named branch.
const FROM_THE_SESSION = new Set(["branch", "created"])

// `git@host:owner/name.git`, `ssh://git@host/owner/name`, `https://host/owner/name.git`.
const repositoryOfRemote = (remote: string): string | null => {
  const scp = /^[^/@:]+@([^/:]+):(.+)$/.exec(remote)
  const [host, path] = scp
    ? [scp[1]!, scp[2]!]
    : URL.canParse(remote)
      ? [new URL(remote).hostname, new URL(remote).pathname]
      : [null, null]
  if (host === null) return null
  const name = path
    .replace(/^\/+/, "")
    .replace(/\.git\/?$/, "")
    .replace(/\/+$/, "")
  return `${host}/${name}`.toLowerCase()
}

// `forgeUrlOf` lowercases the owner and name, and leaves the number last.
const repositoryOfPullRequest = (url: string): string | null => {
  const normal = forgeUrlOf("pr", url)
  if (normal === null) return null
  const { hostname, pathname } = new URL(normal)
  const path = pathname.replace(/\/(?:pull|-\/merge_requests)\/\d+$/, "")
  return `${hostname}${path}`.toLowerCase()
}

const isOpen = (pr: PullRequest) => pr.state === "open" || pr.state === "draft"

// The pull request from `branch` into origin's repository, with its target as `origin/<name>`; an
// open one first.
export const pullRequestBase = (
  pullRequests: ReadonlyArray<PullRequest>,
  branch: string,
  originUrls: ReadonlyArray<string>,
): { readonly base: string; readonly url: string } | null => {
  const repositories = new Set(originUrls.map(repositoryOfRemote))
  const fromBranch = pullRequests.filter(
    (pr) =>
      pr.head === branch &&
      FROM_THE_SESSION.has(pr.relation ?? "") &&
      pr.base !== undefined &&
      repositories.has(repositoryOfPullRequest(pr.url)),
  )
  const pr = fromBranch.find(isOpen) ?? fromBranch[0]
  return pr?.base === undefined ? null : { base: `origin/${pr.base}`, url: pr.url }
}
