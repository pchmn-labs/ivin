import type { ServerContext } from "@ivin/plugin-api/server"
import type { RepoInfo } from "../rules/branch-pr.ts"
import type { IssueReference } from "../rules/issue-reference.ts"
import type { PrStatus } from "../rules/reference-statuses.ts"
import type { Reference } from "../rules/references.ts"
import { onceADay } from "../rules/repeated-failures.ts"

const CACHE_FOR = 5 * 60_000

export interface Cached<T> {
  readonly value: T
  readonly at: number
}

export interface Watch {
  dueAt: number
  fetchedAt: number
  pushedAt: number | undefined
  fetching: boolean
}

// Lives as long as the plugin is active.
export interface GithubState {
  readonly ctx: ServerContext
  readonly projectAccounts: Map<string, Cached<string | null>>
  readonly tokens: Map<string, Cached<string | null>>
  // By working folder; null: the folder has no GitHub repository.
  readonly repos: Map<string, Cached<RepoInfo | null>>
  // By working folder: a lookup that failed is not run again for a few minutes.
  readonly repoFailures: Map<string, Cached<unknown>>
  readonly watched: Map<string, Watch>
  // One poll ticks every watched pull request; null while none is watched.
  readonly prTicker: { stop: (() => void) | null }
  // By `GH_TOKEN`, "" for gh's active account: no status read before then.
  readonly prsPausedUntil: Map<string, number>
  readonly finished: Set<string>
  readonly sessionPushedAt: Map<string, number>
  readonly seenBranch: Map<string, string | null>
  readonly lookingUp: Set<string>
  readonly issueFetchedAt: Map<string, number>
  readonly closedIssues: Set<string>
  readonly readingIssues: Set<string>
  // Tool call ids by session.
  // Session → tool call id → tool name.
  readonly creating: Map<string, Map<string, string>>
  readonly pushing: Map<string, Set<string>>
  // The last transcript event handled by session, so events keep their order while one reads a full event.
  readonly following: Map<string, Promise<void>>
  readonly issueReferences: Map<string, Cached<IssueReference | null>>
  readonly readingReferences: Map<string, Promise<IssueReference | null>>
  readonly lookups: { count: number; readonly waiting: Array<() => void> }
  readonly references: Map<string, Cached<ReadonlyArray<Reference>>>
  readonly statuses: Map<string, Cached<ReadonlyArray<PrStatus>>>
  readonly sweep: { running: Promise<void> | null }
  // Sessions whose citations resolved before roles existed were given theirs since the plugin started.
  readonly rolesBackfilled: Set<string>
}

export const newState = (ctx: ServerContext): GithubState => ({
  ctx,
  projectAccounts: new Map(),
  tokens: new Map(),
  repos: new Map(),
  repoFailures: new Map(),
  watched: new Map(),
  prTicker: { stop: null },
  prsPausedUntil: new Map(),
  finished: new Set(),
  sessionPushedAt: new Map(),
  seenBranch: new Map(),
  lookingUp: new Set(),
  issueFetchedAt: new Map(),
  closedIssues: new Set(),
  readingIssues: new Set(),
  creating: new Map(),
  pushing: new Map(),
  following: new Map(),
  issueReferences: new Map(),
  readingReferences: new Map(),
  lookups: { count: 0, waiting: [] },
  references: new Map(),
  statuses: new Map(),
  sweep: { running: null },
  rolesBackfilled: new Set(),
})

export const fresh = <T>(
  cache: ReadonlyMap<string, Cached<T>>,
  key: string,
  maxAge = CACHE_FOR,
): T | undefined => {
  const hit = cache.get(key)
  return hit !== undefined && Date.now() - hit.at < maxAge ? hit.value : undefined
}

// Every `fresh` read keeps an entry at most CACHE_FOR, so an older one is never read again.
export const dropExpired = (github: GithubState, now = Date.now()) => {
  const caches: ReadonlyArray<Map<string, Cached<unknown>>> = [
    github.projectAccounts,
    github.tokens,
    github.repos,
    github.repoFailures,
    github.issueReferences,
    github.references,
    github.statuses,
  ]
  for (const cache of caches) {
    for (const [key, { at }] of cache) if (now - at >= CACHE_FOR) cache.delete(key)
  }
}

const warn = onceADay((line) => console.warn(line))

export const report = (what: string, error: unknown) =>
  warn(`github: ${what}: ${error instanceof Error ? error.message : String(error)}`)
