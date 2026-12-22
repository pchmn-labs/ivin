import type { GithubReference, MethodArgs, Session } from "@ivin/plugin-api/server"
import { GhError } from "../rules/gh-failure.ts"
import { githubIssueUrl, githubPrUrl } from "../rules/github-url.ts"
import { readIssueReference, type IssueReference } from "../rules/issue-reference.ts"
import { gh, repoOf } from "./gh.ts"
import { fresh, type GithubState } from "./state.ts"

const REFERENCE_LOOKUPS = 4

export const withLookupSlot = async <T>(
  { lookups }: GithubState,
  run: () => Promise<T>,
): Promise<T> => {
  if (lookups.count >= REFERENCE_LOOKUPS) await new Promise<void>((go) => lookups.waiting.push(go))
  else lookups.count += 1
  try {
    return await run()
  } finally {
    const next = lookups.waiting.shift()
    if (next === undefined) lookups.count -= 1
    else next()
  }
}

// null: no issue or pull request with that number in the repository.
export const readReferenceIn = async (
  github: GithubState,
  session: Session,
  repo: string,
  number: number,
): Promise<IssueReference | null> => {
  const key = `${repo.toLowerCase()}#${number}`
  const cached = fresh(github.issueReferences, key)
  if (cached !== undefined) return cached
  const reading = github.readingReferences.get(key)
  if (reading !== undefined) return reading
  const read = withLookupSlot(github, async () => {
    try {
      const output = await gh(github, ["api", `repos/${repo}/issues/${number}`], session)
      return readIssueReference(output, repo)
    } catch (error) {
      if (error instanceof GhError && error.failure.kind === "not-found") return null
      throw error
    }
  })
    .then((value) => {
      github.issueReferences.set(key, { value, at: Date.now() })
      return value
    })
    .finally(() => github.readingReferences.delete(key))
  github.readingReferences.set(key, read)
  return read
}

// The issue or pull request a session's number or URL names, for the composer's `#`.
export const readReference = async (
  github: GithubState,
  args: MethodArgs<"github.reference">,
): Promise<GithubReference | null> => {
  const session = await github.ctx.sessions.get(args.sessionId)
  if (session === undefined) return null
  if (!("url" in args)) {
    const repo = await repoOf(github, session, { retry: true })
    const reference =
      repo === null ? null : await readReferenceIn(github, session, repo.nameWithOwner, args.number)
    return reference === null ? null : { ...reference, otherRepository: false }
  }
  const target = /^https:\/\/github\.com\/([^/]+\/[^/]+)\/(?:issues|pull)\/(\d+)$/.exec(
    githubIssueUrl(args.url) ?? githubPrUrl(args.url) ?? "",
  )
  if (target === null) throw new Error("The URL is not that of a GitHub issue or pull request.")
  const [reference, repo] = await Promise.all([
    readReferenceIn(github, session, target[1]!, Number(target[2])),
    repoOf(github, session, { retry: true }).catch(() => null),
  ])
  if (reference === null) return null
  return { ...reference, otherRepository: repo?.nameWithOwner.toLowerCase() !== target[1] }
}
