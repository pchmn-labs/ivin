import type { Json, Session } from "@ivin/plugin-api/server"
import { GhError } from "../rules/gh-failure.ts"
import { githubIssueUrl, githubPrUrl } from "../rules/github-url.ts"
import { sessionIdArg } from "../rules/command-args.ts"
import { isRecord } from "../rules/is-record.ts"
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
export const readReference = async (github: GithubState, args: Json) => {
  const sessionId = sessionIdArg(args)
  const number = isRecord(args) ? args.number : undefined
  const url = isRecord(args) && typeof args.url === "string" ? args.url : null
  const target =
    url === null
      ? null
      : /^https:\/\/github\.com\/([^/]+\/[^/]+)\/(?:issues|pull)\/(\d+)$/.exec(
          githubIssueUrl(url) ?? githubPrUrl(url) ?? "",
        )
  if (
    sessionId === null ||
    (target === null && !(typeof number === "number" && Number.isSafeInteger(number)))
  ) {
    throw new Error("A session id and an issue number or URL are required.")
  }
  const session = await github.ctx.sessions.get(sessionId)
  if (session === undefined) return null
  if (target === null) {
    const repo = await repoOf(github, session, { retry: true })
    const reference =
      repo === null
        ? null
        : await readReferenceIn(github, session, repo.nameWithOwner, number as number)
    return reference === null ? null : { ...reference, otherRepository: false }
  }
  const [reference, repo] = await Promise.all([
    readReferenceIn(github, session, target[1]!, Number(target[2])),
    repoOf(github, session, { retry: true }).catch(() => null),
  ])
  if (reference === null) return null
  return { ...reference, otherRepository: repo?.nameWithOwner.toLowerCase() !== target[1] }
}
