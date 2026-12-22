import type { ExecResult } from "@ivin/plugin-api/server"
import type { GhFailure } from "./gh-failure.ts"
import { failureOfError, readGraphqlResponse } from "./graphql-response.ts"
import { isRecord } from "./is-record.ts"
import { ROLLUP_FIELDS, rollupOf } from "./reference-statuses.ts"

// GitHub counts a query by its connections, not its pull requests: a batch costs one point.
export const PR_BATCH = 25

const PR_FIELDS = `state isDraft title reviewDecision mergeable mergeStateStatus updatedAt body
baseRefName headRefName isCrossRepository
closingIssuesReferences(first: 100) { nodes { url } }
${ROLLUP_FIELDS}`

const PR_URL = /^https:\/\/github\.com\/([^/]+)\/([^/]+)\/pull\/(\d+)$/

export const prBatchQuery = (urls: ReadonlyArray<string>): string | null => {
  const aliases = urls.map((url, index) => {
    const match = PR_URL.exec(url)
    if (match === null) return null
    const [, owner, name, number] = match
    return `p${index}: repository(owner: ${JSON.stringify(owner)}, name: ${JSON.stringify(name)}) { pullRequest(number: ${number}) { ...pr } }`
  })
  if (aliases.some((alias) => alias === null)) return null
  return `query {\n${aliases.join("\n")}\n}\nfragment pr on PullRequest { ${PR_FIELDS} }`
}

export interface PrBatch {
  // Each URL's pull request in the shape of `gh pr view --json`, or why it could not be read.
  readonly views: ReadonlyArray<string | GhFailure>
  // When the account's GraphQL points come back, once they ran out.
  readonly pausedUntil: number | null
}

const viewOf = (pr: Record<string, unknown>): string => {
  const { commits: _commits, closingIssuesReferences, ...fields } = pr
  return JSON.stringify({
    ...fields,
    statusCheckRollup: rollupOf(pr),
    closingIssuesReferences:
      isRecord(closingIssuesReferences) && Array.isArray(closingIssuesReferences.nodes)
        ? closingIssuesReferences.nodes
        : [],
  })
}

// Reads the output of `gh api -i graphql` on `prBatchQuery(urls)`, headers first.
export const readPrBatch = (result: ExecResult, count: number, now: number): PrBatch => {
  const response = readGraphqlResponse(result, now)
  const { errors, failure, pausedUntil } = response
  const data = response.data ?? {}
  const views = Array.from({ length: count }, (_, index): string | GhFailure => {
    const alias = `p${index}`
    const repository = data[alias]
    const pr = isRecord(repository) ? repository.pullRequest : null
    if (isRecord(pr)) return viewOf(pr)
    const own = errors.find((error) => Array.isArray(error.path) && error.path[0] === alias)
    if (own !== undefined) return failureOfError(own)
    return failure ?? { kind: "not-found", detail: "" }
  })
  return { views, pausedUntil }
}
