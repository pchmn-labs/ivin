import type { ExecResult } from "@ivin/plugin-api/server"
import { classifyGhFailure, type GhFailure } from "./gh-failure.ts"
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

const RATE_LIMITED = new Set(["RATE_LIMIT", "RATE_LIMITED"])

const header = (headers: string, name: string): number | null => {
  const value = new RegExp(`^${name}:\\s*(\\d+)`, "im").exec(headers)?.[1]
  return value === undefined ? null : Number(value)
}

const failureOf = (error: Record<string, unknown>): GhFailure => {
  const detail = typeof error.message === "string" ? error.message : ""
  if (RATE_LIMITED.has(String(error.type))) return { kind: "rate-limit", detail }
  if (error.type === "NOT_FOUND") return { kind: "not-found", detail }
  return { kind: "other", detail }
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
  const split = result.stdout.startsWith("HTTP/") ? result.stdout.search(/\r?\n\r?\n/) : -1
  const headers = split === -1 ? "" : result.stdout.slice(0, split)
  const body = split === -1 ? result.stdout : result.stdout.slice(split).trim()
  let parsed: unknown
  try {
    parsed = JSON.parse(body)
  } catch {
    parsed = null
  }
  const errors = (isRecord(parsed) && Array.isArray(parsed.errors) ? parsed.errors : []).filter(
    isRecord,
  )
  const hasPayload = isRecord(parsed) && (isRecord(parsed.data) || errors.length > 0)
  const unnamed = errors.find((error) => !Array.isArray(error.path))
  const whole: GhFailure | null =
    unnamed !== undefined
      ? failureOf(unnamed)
      : !hasPayload
        ? result.exitCode === 0
          ? { kind: "other", detail: "" }
          : classifyGhFailure({ stderr: result.stderr })
        : null
  const reset = header(headers, "x-ratelimit-reset")
  const limited = whole?.kind === "rate-limit" || header(headers, "x-ratelimit-remaining") === 0
  // Without the reset header, the hour's window can end any time: read again in a few minutes.
  const pausedUntil = limited ? (reset === null ? now + 5 * 60_000 : reset * 1000) : null
  const data = isRecord(parsed) && isRecord(parsed.data) ? parsed.data : {}
  const views = Array.from({ length: count }, (_, index): string | GhFailure => {
    const alias = `p${index}`
    const repository = data[alias]
    const pr = isRecord(repository) ? repository.pullRequest : null
    if (isRecord(pr)) return viewOf(pr)
    const own = errors.find((error) => Array.isArray(error.path) && error.path[0] === alias)
    if (own !== undefined) return failureOf(own)
    return whole ?? { kind: "not-found", detail: "" }
  })
  return { views, pausedUntil }
}
