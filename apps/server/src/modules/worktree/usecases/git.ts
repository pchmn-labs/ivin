import type { Change, GitStatusEntry } from "@ivin/contracts/file"
import { Context, Data, type Effect, type Stream } from "effect"
import type { Divergence } from "../rules/checkout-sync.ts"
import type { Branches, WorktreeEntry } from "../rules/git-output.ts"
import type { GrepMatch } from "../rules/grep-output.ts"
import type { WorktreeState } from "../rules/worktree-removal.ts"

// `message` is git's own output.
export class GitError extends Data.TaggedError("GitError")<{
  readonly message: string
  readonly stash?: string
}> {}

// No `to`: the working folder.
export interface CommitRange {
  readonly from: string
  readonly to?: string
}

export interface ChangeListing {
  readonly range: CommitRange
  readonly changes: ReadonlyArray<Change>
}

export interface Tips {
  readonly head: string
  // The base's short name, such as `origin/main`, and its commit.
  readonly base: string
  readonly baseCommit: string
}

export interface GrepRequest {
  readonly pattern: string
  readonly matchCase: boolean
  readonly wholeWord: boolean
  readonly regex: boolean
  // Magic pathspecs, such as `:(glob)**/*.ts`; none searches the whole folder.
  readonly pathspecs: ReadonlyArray<string>
  readonly ignored: boolean
}

export class Git extends Context.Service<
  Git,
  {
    readonly listWorktrees: (repo: string) => Effect.Effect<readonly WorktreeEntry[], GitError>
    readonly listBranches: (repo: string) => Effect.Effect<Branches, GitError>
    readonly hasRemote: (repo: string, remote: string) => Effect.Effect<boolean, GitError>
    // `origin/<name>` from `refs/remotes/origin/HEAD`, null when the clone never recorded it.
    readonly originHead: (repo: string) => Effect.Effect<string | null>
    readonly fetch: (repo: string, remote: string) => Effect.Effect<void, GitError>
    readonly createWorktree: (
      repo: string,
      worktree: { readonly path: string; readonly branch: string; readonly base: string },
    ) => Effect.Effect<void, GitError>
    readonly checkout: (folder: string, branch: string) => Effect.Effect<void, GitError>
    // `remote` is `origin/<name>`.
    readonly checkoutTracking: (
      folder: string,
      remote: string,
      branch: string,
    ) => Effect.Effect<void, GitError>
    // Null outside a repository and on a detached HEAD.
    readonly currentBranch: (folder: string) => Effect.Effect<string | null>
    // Tracked files only: untracked ones survive a checkout unless git names them.
    readonly hasLocalChanges: (folder: string) => Effect.Effect<boolean, GitError>
    readonly isClean: (folder: string) => Effect.Effect<boolean, GitError>
    // Squash merges included: a squashed branch is not an ancestor of `target`.
    readonly isMergedInto: (
      folder: string,
      target: string,
    ) => Effect.Effect<Pick<WorktreeState, "merged" | "hasCommits">, GitError>
    // Git refuses a worktree with changes unless `discardChanges`, and a locked one always.
    readonly removeWorktree: (
      repo: string,
      path: string,
      options?: { readonly discardChanges: boolean },
    ) => Effect.Effect<void, GitError>
    // Merged or not. Fails when the branch is no longer at `commit`, or is checked out somewhere.
    readonly deleteBranch: (
      repo: string,
      branch: string,
      commit: string,
    ) => Effect.Effect<void, GitError>
    // Git refuses to remove such a worktree; it removes one whose submodules were never initialized.
    readonly hasInitializedSubmodules: (folder: string) => Effect.Effect<boolean, GitError>
    // Those of the index, and those once checked out here.
    readonly holdsSubmodules: (folder: string) => Effect.Effect<boolean, GitError>
    // HEAD's commits that no local or remote branch other than `branch` holds.
    readonly commitsOnNoOtherBranch: (
      folder: string,
      branch: string | null,
    ) => Effect.Effect<number, GitError>
    // Epoch milliseconds, null before the first commit.
    readonly lastCommitAt: (folder: string) => Effect.Effect<number | null>
    // Untracked files included, so they no longer block a checkout or a fast-forward.
    // True when a stash was made: with nothing to save git succeeds and makes none.
    readonly stash: (folder: string, message: string) => Effect.Effect<boolean, GitError>
    // Puts the latest stash back and drops it.
    readonly popStash: (folder: string) => Effect.Effect<void, GitError>
    // Null before the first commit.
    readonly headCommit: (folder: string) => Effect.Effect<string | null>
    // Untracked files stay out, as the user was never shown them.
    readonly commitTracked: (folder: string, message: string) => Effect.Effect<void, GitError>
    readonly fastForward: (folder: string, upstream: string) => Effect.Effect<void, GitError>
    readonly divergence: (
      folder: string,
      branch: string,
      upstream: string,
    ) => Effect.Effect<Divergence, GitError>
    readonly isIgnored: (repo: string, path: string) => Effect.Effect<boolean>
    // Of the names in `folder`, those git ignores; none outside a repository.
    readonly ignoredNames: (
      folder: string,
      names: ReadonlyArray<string>,
    ) => Effect.Effect<ReadonlySet<string>>
    // The ignored folders of `folder` that hold no tracked file, relative to it; none outside a repository.
    readonly ignoredFolders: (folder: string) => Effect.Effect<ReadonlySet<string>>
    // Ignored files matching the gitignore-syntax patterns of `patternsFile`, inside ignored folders too.
    readonly ignoredFilesMatching: (
      repo: string,
      patternsFile: string,
    ) => Effect.Effect<ReadonlyArray<string>, GitError>
    // Paths relative to `folder`, none outside a repository.
    readonly statusOf: (folder: string) => Effect.Effect<ReadonlyArray<GitStatusEntry>, GitError>
    // The repository's own folder for `folder`, which holds HEAD and the index; null outside a repository.
    readonly gitDir: (folder: string) => Effect.Effect<string | null>
    // Not ignored, untracked included and tracked-but-deleted left out, relative to `folder`; null outside a repository.
    readonly listFiles: (folder: string) => Effect.Effect<ReadonlyArray<string> | null, GitError>
    // The matching lines of the files of `folder`, untracked ones included, in batches as git finds
    // them; outside a repository, of every file. Paths relative to `folder`, binary files skipped.
    readonly grep: (
      folder: string,
      request: GrepRequest,
    ) => Effect.Effect<Stream.Stream<ReadonlyArray<GrepMatch>, GitError>, GitError>
    // Against HEAD's commit, untracked files included, or between the commits of `range`; relative
    // to `folder`, null outside a repository.
    readonly listChanges: (
      folder: string,
      range?: CommitRange,
    ) => Effect.Effect<ChangeListing | null, GitError>
    // The unified diff of one of those changes, over the listing's range; null when it is longer
    // than `limit` bytes.
    readonly diffOf: (
      folder: string,
      change: Change,
      limit: number,
      range: CommitRange,
    ) => Effect.Effect<string | null, GitError>
    // `base` is a full ref name. Null before the first commit, or when `base` does not exist.
    readonly tips: (folder: string, base: string) => Effect.Effect<Tips | null>
    // The first of the full ref names `candidates` that exists.
    readonly findRef: (
      folder: string,
      candidates: ReadonlyArray<string>,
    ) => Effect.Effect<string | null>
    // Each remote's URL once, none outside a repository.
    readonly originUrls: (folder: string) => Effect.Effect<ReadonlyArray<string>>
    // False on a branch with no commit yet.
    readonly hasCommit: (folder: string) => Effect.Effect<boolean>
    // Null when HEAD and `target` share no commit.
    readonly mergeBase: (folder: string, target: string) => Effect.Effect<string | null, GitError>
    // Back to HEAD in the index and on disk, or deleted when untracked or new.
    readonly discard: (
      folder: string,
      changes: ReadonlyArray<Change>,
    ) => Effect.Effect<void, GitError>
  }
>()("ivin/server/Git") {}
