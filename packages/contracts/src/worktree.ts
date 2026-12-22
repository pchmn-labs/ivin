import { Schema } from "effect"
import { Rpc, RpcGroup } from "effect/rpc"
import { IssueAnnotationData, PrAnnotationData } from "./annotation.ts"

export const Worktree = Schema.Struct({
  path: Schema.String,
  // Null on a detached HEAD, or in a workspace's working folder whose worktrees differ.
  branch: Schema.NullOr(Schema.String),
  // A workspace's working folder: each worktree's subfolder and branch.
  repositories: Schema.optionalKey(
    Schema.Array(Schema.Struct({ name: Schema.String, branch: Schema.NullOr(Schema.String) })),
  ),
})
export type Worktree = typeof Worktree.Type

export const CheckoutStatus = Schema.Struct({
  // Null on a detached HEAD.
  branch: Schema.NullOr(Schema.String),
  // Null without origin or when origin has no default branch.
  defaultBranch: Schema.NullOr(Schema.String),
  // Git refuses to check out a branch another worktree holds.
  defaultBranchInWorktree: Schema.Boolean,
  // Commits the branch can fast-forward from `origin/<branch>`; 0 when the two diverged.
  behind: Schema.Number,
})
export type CheckoutStatus = typeof CheckoutStatus.Type
export const Branch = Schema.Struct({
  // `origin/<name>` for a remote branch.
  name: Schema.String,
  remote: Schema.Boolean,
  // The checkout or worktree that has it checked out, null when none does.
  worktreePath: Schema.NullOr(Schema.String),
})
export type Branch = typeof Branch.Type

export const BranchList = Schema.Struct({
  branches: Schema.Array(Branch),
  // `fetching`: origin is being fetched and another list follows.
  fetch: Schema.Literals(["fetching", "done", "failed"]),
})
export type BranchList = typeof BranchList.Type

// `gitMessage` is git's own output.
export class WorktreeGitFailed extends Schema.TaggedError<WorktreeGitFailed>()(
  "WorktreeGitFailed",
  {
    projectPath: Schema.String,
    gitMessage: Schema.String,
  },
) {}

// What deleting a worktree throws away for good.
export const WorktreeLoss = Schema.Struct({
  uncommittedFiles: Schema.Number,
  // On no other branch, local or remote, and not merged.
  commits: Schema.Number,
})
export type WorktreeLoss = typeof WorktreeLoss.Type

export const WorktreeUse = Schema.Literals(["agent", "tab", "terminal"])
export type WorktreeUse = typeof WorktreeUse.Type

export const WorktreeState = Schema.Struct({
  ...Worktree.fields,
  detached: Schema.Boolean,
  // Null when nothing uses it: it cannot be deleted otherwise.
  use: Schema.NullOr(WorktreeUse),
  // Clean, merged, and with a commit or a session of its own.
  canGo: Schema.Boolean,
  loss: WorktreeLoss,
  // Opaque; changes with its commits and the content of its uncommitted files.
  version: Schema.String,
  // The branch new worktrees start from, such as `origin/main`; null without an origin, and in a
  // workspace's working folder whose repositories have different ones.
  base: Schema.NullOr(Schema.String),
  // Commits the base does not hold, those of a squash-merged branch included; null when a
  // repository has no base.
  commitsNotInBase: Schema.NullOr(Schema.Number),
  hasCommits: Schema.Boolean,
  merged: Schema.Boolean,
  // Another worktree is inside its folder, and would be deleted with it.
  holdsWorktree: Schema.Boolean,
  // Git deletes such a worktree only by force, with the submodules' own commits.
  holdsSubmodules: Schema.Boolean,
  // Those in use first, then the latest; archived ones included.
  sessions: Schema.Array(
    Schema.Struct({
      id: Schema.String,
      title: Schema.String,
      tabOpen: Schema.Boolean,
      // A turn or a background task runs, or it waits on the user.
      working: Schema.Boolean,
    }),
  ),
  // The latest of its sessions' last event, its last commit and its last uncommitted change.
  lastActivityAt: Schema.NullOr(Schema.DateTimeUtcFromMillis),
  // Those linked to its sessions, the ones a session is about first.
  pullRequests: Schema.Array(PrAnnotationData),
  issues: Schema.Array(IssueAnnotationData),
})
export type WorktreeState = typeof WorktreeState.Type

// Git could not read this worktree, so what deleting it would lose is unknown.
export const UnreadWorktree = Schema.Struct({ ...Worktree.fields, unread: Schema.Literal(true) })
export type UnreadWorktree = typeof UnreadWorktree.Type

export const WorktreeStates = Schema.Struct({
  worktrees: Schema.Array(Schema.Union([WorktreeState, UnreadWorktree])),
  // `fetching`: origin is being fetched and another list follows.
  fetch: Schema.Literals(["fetching", "done", "failed"]),
  readAt: Schema.DateTimeUtcFromMillis,
})
export type WorktreeStates = typeof WorktreeStates.Type

export const WorktreeKeptReason = Schema.Union([
  Schema.TaggedStruct("inUse", { use: WorktreeUse }),
  Schema.TaggedStruct("losesMore", {}),
  // What it loses is no longer what the user was shown, though not more of it.
  Schema.TaggedStruct("changed", {}),
  Schema.TaggedStruct("branchChanged", {}),
  Schema.TaggedStruct("holdsWorktree", {}),
  Schema.TaggedStruct("holdsSubmodules", {}),
  // `lockReason` is what the user gave git, empty when they gave none.
  Schema.TaggedStruct("locked", { lockReason: Schema.String }),
  Schema.TaggedStruct("unread", {}),
  Schema.TaggedStruct("refused", {
    // Git's own output.
    gitMessage: Schema.String,
    // In a workspace's working folder, the subfolders deleted before git refused.
    deletedWorktrees: Schema.Array(Schema.String),
  }),
])
export type WorktreeKeptReason = typeof WorktreeKeptReason.Type

// Local branches git refused to delete, or that moved meanwhile, though their worktree is gone.
const BranchesKept = Schema.Array(Schema.String)

export const WorktreeDeletion = Schema.Union([
  Schema.TaggedStruct("deleted", {
    path: Schema.String,
    branchesKept: BranchesKept,
    // Some files could not be deleted, though git no longer knows the worktree.
    folderLeft: Schema.Boolean,
  }),
  Schema.TaggedStruct("kept", {
    path: Schema.String,
    branchesKept: BranchesKept,
    reason: WorktreeKeptReason,
    // As it is now; null when it could not be read.
    worktree: Schema.NullOr(WorktreeState),
  }),
])
export type WorktreeDeletion = typeof WorktreeDeletion.Type

export const WorktreeRpcs = RpcGroup.make(
  // The project's linked worktrees, without its checkout, or a workspace's working folders; none
  // outside a git repository, and a failure when git cannot list them.
  Rpc.make("worktree.list", {
    payload: { projectPath: Schema.String },
    success: Schema.Array(Worktree),
    error: WorktreeGitFailed,
  }),
  // What a new worktree starts from, from the refs as last fetched: `origin/<name>`, or `HEAD`
  // without an origin. Null when origin has no default branch or outside a git repository.
  Rpc.make("worktree.newBase", {
    payload: { projectPath: Schema.String },
    success: Schema.NullOr(Schema.String),
  }),
  // Fetches origin first, reusing a fetch younger than two minutes. Null outside a git repository.
  Rpc.make("worktree.checkoutStatus", {
    payload: { projectPath: Schema.String },
    success: Schema.NullOr(CheckoutStatus),
  }),
  // The project's local and origin's branches as they are, then again once origin is fetched,
  // which happens at most once a minute. Empty outside a git repository.
  Rpc.make("worktree.listBranches", {
    payload: { projectPath: Schema.String },
    success: BranchList,
    error: WorktreeGitFailed,
    stream: true,
  }),
  // Each of the project's worktrees with what decides whether it can be deleted, as it is, then again
  // once origin is fetched. Empty outside a git repository.
  Rpc.make("worktree.listStates", {
    payload: { projectPath: Schema.String },
    success: WorktreeStates,
    error: WorktreeGitFailed,
    stream: true,
  }),
  // Deletes each worktree and its local branch, unless it is in use, or would lose something other
  // than what the user agreed to. One answer per worktree, as it is done; a client that stops listening
  // stops the deletion after the worktree in progress.
  Rpc.make("worktree.delete", {
    payload: {
      projectPath: Schema.String,
      worktrees: Schema.Array(
        Schema.Struct({
          path: Schema.String,
          branch: Schema.NullOr(Schema.String),
          repositories: Worktree.fields.repositories,
          loss: WorktreeLoss,
          version: Schema.String,
        }),
      ),
    },
    success: WorktreeDeletion,
    error: WorktreeGitFailed,
    stream: true,
  }),
)
