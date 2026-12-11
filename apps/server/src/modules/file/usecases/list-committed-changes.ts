import { PrAnnotationData } from "@ivin/contracts/annotation"
import type {
  Change,
  CommittedChangeList,
  CommittedRepository,
  ReplacedBase,
} from "@ivin/contracts/file"
import { Context, Effect, Layer, Schema } from "effect"
import { AnnotationStore } from "../../annotation/usecases/annotation-store.ts"
import { type CommitRange, Git, type Tips } from "../../worktree/usecases/git.ts"
import { pullRequestBase } from "../rules/pull-request-base.ts"
import { gitFailed } from "./git-failed.ts"
import { rootOf } from "./list-changes.ts"
import { prefixChange, type Repository, sessionRoot } from "./repositories.ts"

type Automatic = Extract<CommittedChangeList, { kind: "listed" }>["automatic"]

type Unlisted = Exclude<CommittedChangeList, { kind: "listed" }>

export type CommittedListing =
  | Unlisted
  | {
      readonly kind: "listed"
      readonly root: string
      readonly base: string
      readonly range: CommitRange
      readonly changes: ReadonlyArray<Change>
    }

const FOLDERS_KEPT = 32

export class CommittedListings extends Context.Service<
  CommittedListings,
  {
    // The last listing of each of the folders read most recently, with the tips it was read at.
    readonly get: (root: string, tips: Tips) => CommittedListing | null
    readonly set: (root: string, tips: Tips, listing: CommittedListing) => void
  }
>()("ivin/server/CommittedListings") {}

const keyOf = ({ head, base, baseCommit }: Tips) => `${head} ${base} ${baseCommit}`

export const layerCommittedListings = Layer.sync(CommittedListings)(() => {
  const listings = new Map<string, { readonly key: string; readonly listing: CommittedListing }>()
  return {
    get: (root, tips) => {
      const kept = listings.get(root)
      if (kept?.key !== keyOf(tips)) return null
      listings.delete(root)
      listings.set(root, kept)
      return kept.listing
    },
    set: (root, tips, listing) => {
      listings.delete(root)
      listings.set(root, { key: keyOf(tips), listing })
      for (const oldest of listings.keys()) {
        if (listings.size <= FOLDERS_KEPT) break
        listings.delete(oldest)
      }
    },
  }
})

const unlisted = (kind: Unlisted["kind"]) => ({ kind }) as const

const ORIGIN_HEAD = "refs/remotes/origin/HEAD"

// Git shortens to `remotes/origin/main` when a local branch is named `origin/main`.
const defaultBranchOf = (root: string) =>
  Git.use((git) => git.originHead(root)).pipe(
    Effect.map((name) => name?.replace(/^remotes\//, "") ?? null),
  )

const listBetween = (sessionId: string, root: string, head: string, baseRef: string) =>
  Effect.gen(function* () {
    const git = yield* Git
    if ((yield* git.gitDir(root)) === null) return unlisted("not_repository")
    const failed = gitFailed(sessionId)
    // A local base keeps `refs/heads/`, so a local `origin/x` never reads as origin's x.
    let base = baseRef.replace(/^refs\/remotes\//, "")
    if (baseRef === ORIGIN_HEAD) {
      if (!(yield* git.hasRemote(root, "origin").pipe(Effect.mapError(failed))))
        return unlisted("no_origin")
      const originHead = yield* defaultBranchOf(root)
      if (originHead === null) return unlisted("no_default_branch")
      base = originHead
    }
    if (!(yield* git.hasCommit(root)))
      return { kind: "listed", root, base, range: { from: head }, changes: [] } as const
    const mergeBase = yield* git.mergeBase(root, baseRef).pipe(Effect.mapError(failed))
    if (mergeBase === null) return unlisted("no_merge_base")
    const listing = yield* git
      .listChanges(root, { from: mergeBase, to: head })
      .pipe(Effect.mapError(failed))
    if (listing === null) return unlisted("not_repository")
    return { kind: "listed", root, base, ...listing } as const
  })

const listAgainst = (sessionId: string, root: string, baseRef: string) =>
  Effect.gen(function* () {
    const tips = yield* (yield* Git).tips(root, baseRef)
    if (tips === null) return yield* listBetween(sessionId, root, "HEAD", baseRef)
    const cache = yield* CommittedListings
    const kept = cache.get(root, tips)
    if (kept !== null) return kept
    const listing: CommittedListing = yield* listBetween(sessionId, root, tips.head, baseRef)
    // These depend only on the two commits; the others on the remote's config.
    if (listing.kind === "listed" || listing.kind === "no_merge_base")
      cache.set(root, tips, listing)
    return listing
  })

const pullRequestBaseOf = (sessionId: string, root: string) =>
  Effect.gen(function* () {
    const annotations = yield* (yield* AnnotationStore).list({ _tag: "session", sessionId }, "pr")
    const pullRequests = annotations.flatMap(({ data }) =>
      Schema.is(PrAnnotationData)(data) ? [data] : [],
    )
    if (pullRequests.length === 0) return null
    const git = yield* Git
    const branch = yield* git.currentBranch(root)
    if (branch === null) return null
    return pullRequestBase(pullRequests, branch, yield* git.originUrls(root))
  })

// `origin/x` is origin's branch x; a local branch comes as `refs/heads/x`, or as `x`.
const refOf = (root: string, branch: string) =>
  Git.use((git) =>
    git.findRef(root, [
      branch.startsWith("refs/heads/")
        ? branch
        : branch.startsWith("origin/")
          ? `refs/remotes/${branch}`
          : `refs/heads/${branch}`,
    ]),
  )

const listAgainstBranch = (sessionId: string, root: string, branch: string) =>
  Effect.gen(function* () {
    const ref = yield* refOf(root, branch)
    if (ref === null) return { replaced: { base: branch, reason: "missing" } as const }
    const listing = yield* listAgainst(sessionId, root, ref)
    return listing.kind === "no_merge_base"
      ? { replaced: { base: branch, reason: "unrelated" } as const }
      : { listing }
  })

const sharesCommit = (root: string, branch: string) =>
  Effect.gen(function* () {
    const ref = yield* refOf(root, branch)
    if (ref === null) return false
    const git = yield* Git
    return (yield* git.mergeBase(root, ref).pipe(Effect.orElseSucceed(() => null))) !== null
  })

const compared = (
  listing: Extract<CommittedListing, { kind: "listed" }>,
  base: string | null,
  pullRequest: string | undefined,
  replaced: ReplacedBase | null,
) => ({
  ...listing,
  automatic: { base, ...(pullRequest !== undefined && { pullRequest }) } as Automatic,
  ...(replaced !== null && { replaced }),
})

// Tries the base asked for, then the pull request's target, then origin's default branch; the
// first that gave way is named in `replaced`.
export const committedChangesIn = (sessionId: string, root: string, base?: string) =>
  Effect.gen(function* () {
    const pullRequest = yield* pullRequestBaseOf(sessionId, root)
    let replaced: ReplacedBase | null = null
    for (const branch of new Set([base, pullRequest?.base])) {
      if (branch === undefined) continue
      const tried = yield* listAgainstBranch(sessionId, root, branch)
      if ("replaced" in tried) {
        replaced ??= tried.replaced
        continue
      }
      if (tried.listing.kind !== "listed") return tried.listing
      // Named, not listed: a second listing would evict this one from the cache.
      const automatic =
        branch !== base
          ? branch
          : pullRequest !== null && (yield* sharesCommit(root, pullRequest.base))
            ? pullRequest.base
            : yield* defaultBranchOf(root)
      return compared(tried.listing, automatic, pullRequest?.url, replaced)
    }
    const listing = yield* listAgainst(sessionId, root, ORIGIN_HEAD)
    if (listing.kind === "listed")
      return compared(listing, listing.base, pullRequest?.url, replaced)
    return replaced?.reason === "unrelated" ? unlisted("no_merge_base") : listing
  })

export const committedChangesOf = (sessionId: string, base?: string) =>
  rootOf(sessionId).pipe(Effect.flatMap((root) => committedChangesIn(sessionId, root, base)))

const listRepositoryCommittedChanges = (sessionId: string, base?: string) =>
  committedChangesOf(sessionId, base).pipe(
    Effect.map((listing): CommittedChangeList =>
      listing.kind === "listed"
        ? {
            kind: "listed",
            base: listing.base,
            automatic: listing.automatic,
            ...(listing.replaced !== undefined && { replaced: listing.replaced }),
            changes: listing.changes,
          }
        : listing,
    ),
  )

const joined = (names: ReadonlyArray<string | null | undefined>) =>
  [...new Set(names.filter((name) => name !== null && name !== undefined))].join(" and ")

const shownListing = (
  repository: Repository,
  listing: Effect.Success<ReturnType<typeof committedChangesIn>>,
): CommittedRepository["listing"] | null => {
  if (listing.kind !== "listed")
    return listing.kind === "not_repository" ? null : { kind: listing.kind }
  return {
    kind: "listed",
    base: listing.base,
    automatic: listing.automatic,
    ...(listing.replaced !== undefined && { replaced: listing.replaced }),
    changes: listing.changes.map((change) => prefixChange(repository, change)),
  }
}

export const listCommittedChanges = (
  sessionId: string,
  base?: string,
  bases?: Readonly<Record<string, string>>,
) =>
  Effect.gen(function* () {
    const { repositories } = yield* sessionRoot(sessionId)
    if (repositories === null) return yield* listRepositoryCommittedChanges(sessionId, base)
    const git = yield* Git
    const listings = []
    const shown: CommittedRepository[] = []
    for (const repository of repositories) {
      const listing = yield* committedChangesIn(
        sessionId,
        repository.folder,
        bases?.[repository.name] ?? base,
      )
      listings.push({ repository, listing })
      const own = shownListing(repository, listing)
      if (own === null) continue
      shown.push({
        name: repository.name,
        branch: yield* git.currentBranch(repository.folder),
        listing: own,
      })
    }
    const listed = listings.flatMap(({ repository, listing }) =>
      listing.kind === "listed" ? [{ repository, listing }] : [],
    )
    if (listed.length === 0) {
      const first = listings[0]?.listing
      return first === undefined || first.kind === "listed" ? unlisted("not_repository") : first
    }
    // A branch one repository lacks is only replaced when no repository compares with it.
    const replaced = listed.every(({ listing }) => listing.replaced !== undefined)
      ? listed[0]!.listing.replaced
      : undefined
    const pullRequest = listed.find(({ listing }) => listing.automatic.pullRequest)?.listing
      .automatic.pullRequest
    return {
      kind: "listed",
      base: joined(listed.map(({ listing }) => listing.base)),
      automatic: {
        base: joined(listed.map(({ listing }) => listing.automatic.base)) || null,
        ...(pullRequest !== undefined && { pullRequest }),
      },
      ...(replaced !== undefined && { replaced }),
      changes: listed
        .flatMap(({ repository, listing }) =>
          listing.changes.map((change) => prefixChange(repository, change)),
        )
        .sort((a, b) => a.path.localeCompare(b.path)),
      repositories: shown,
    } satisfies CommittedChangeList
  })

// Each repository's branches, with no fetch; origin's default branch first.
export const listBaseBranches = (sessionId: string, repository?: string) =>
  Effect.gen(function* () {
    const { root, repositories } = yield* sessionRoot(sessionId)
    const git = yield* Git
    const defaults = new Set<string>()
    const origin = new Set<string>()
    const local = new Set<string>()
    const named = repositories?.filter((candidate) => candidate.name === repository)
    const folders = (named?.length ? named : repositories)?.map(({ folder }) => folder) ?? [root]
    for (const folder of folders) {
      const branches = yield* git.listBranches(folder).pipe(Effect.mapError(gitFailed(sessionId)))
      const originHead = yield* defaultBranchOf(folder)
      if (originHead !== null) defaults.add(originHead.slice("origin/".length))
      for (const name of branches.local) local.add(name)
      for (const name of branches.remote)
        if (name.startsWith("origin/")) origin.add(name.slice("origin/".length))
    }
    return {
      origin: [...defaults, ...[...origin].filter((name) => !defaults.has(name)).sort()],
      local: [...local].sort(),
    }
  })
