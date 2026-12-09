import { PrAnnotationData } from "@ivin/contracts/annotation"
import type { Change, CommittedChangeList } from "@ivin/contracts/file"
import { Context, Effect, Layer, Schema } from "effect"
import { AnnotationStore } from "../../annotation/usecases/annotation-store.ts"
import { type CommitRange, Git, type Tips } from "../../worktree/usecases/git.ts"
import { pullRequestBase } from "../rules/pull-request-base.ts"
import { gitFailed } from "./git-failed.ts"
import { rootOf } from "./list-changes.ts"
import { prefixChange, sessionRoot } from "./repositories.ts"

type Unlisted = Exclude<CommittedChangeList, { kind: "listed" }>

export type CommittedListing =
  | Unlisted
  | {
      readonly kind: "listed"
      readonly root: string
      readonly base: string
      readonly missing?: string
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

const listBetween = (sessionId: string, root: string, head: string, baseRef: string) =>
  Effect.gen(function* () {
    const git = yield* Git
    if ((yield* git.gitDir(root)) === null) return unlisted("not_repository")
    const failed = gitFailed(sessionId)
    let base = baseRef.replace(/^refs\/(?:heads|remotes)\//, "")
    if (baseRef === ORIGIN_HEAD) {
      if (!(yield* git.hasRemote(root, "origin").pipe(Effect.mapError(failed))))
        return unlisted("no_origin")
      const originHead = yield* git.originHead(root)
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
    return pullRequestBase(pullRequests, branch, yield* git.remoteUrls(root))
  })

const withMissing = (listing: CommittedListing, missing: string | null): CommittedListing =>
  listing.kind === "listed" && missing !== null ? { ...listing, missing } : listing

// `origin/x` is origin's branch x, and `x` a local branch.
const refOf = (root: string, branch: string) =>
  Git.use((git) => git.findRef(root, [`refs/heads/${branch}`, `refs/remotes/${branch}`]))

// `base`: the branch asked for; without it, or when the clone lacks it, the pull request's target
// branch, then origin's default branch. `missing` names the first one the clone lacks.
export const committedChangesIn = (sessionId: string, root: string, base?: string) =>
  Effect.gen(function* () {
    let missing: string | null = null
    const tryBranch = (branch: string | null) =>
      Effect.gen(function* () {
        if (branch === null) return null
        const ref = yield* refOf(root, branch)
        if (ref === null) missing ??= branch
        return ref
      })
    const ref =
      (yield* tryBranch(base ?? null)) ??
      (yield* tryBranch(yield* pullRequestBaseOf(sessionId, root))) ??
      ORIGIN_HEAD
    return withMissing(yield* listAgainst(sessionId, root, ref), missing)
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
            ...(listing.missing !== undefined && { missing: listing.missing }),
            changes: listing.changes,
          }
        : listing,
    ),
  )

export const listCommittedChanges = (sessionId: string, base?: string) =>
  Effect.gen(function* () {
    const { repositories } = yield* sessionRoot(sessionId)
    if (repositories === null) return yield* listRepositoryCommittedChanges(sessionId, base)
    const listings = []
    for (const repository of repositories) {
      listings.push({
        repository,
        listing: yield* committedChangesIn(sessionId, repository.folder, base),
      })
    }
    const listed = listings.flatMap(({ repository, listing }) =>
      listing.kind === "listed" ? [{ repository, listing }] : [],
    )
    if (listed.length === 0) return listings[0]?.listing ?? ({ kind: "not_repository" } as const)
    // A branch one repository lacks is only missing when no repository has it.
    const missing = listed.every(({ listing }) => listing.missing !== undefined)
      ? listed[0]!.listing.missing
      : undefined
    return {
      kind: "listed",
      base: [...new Set(listed.map(({ listing }) => listing.base))].join(" and "),
      ...(missing !== undefined && { missing }),
      changes: listed
        .flatMap(({ repository, listing }) =>
          listing.changes.map((change) => prefixChange(repository, change)),
        )
        .sort((a, b) => a.path.localeCompare(b.path)),
    } satisfies CommittedChangeList
  })
