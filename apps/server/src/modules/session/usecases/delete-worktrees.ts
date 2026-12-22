import type { WorktreeDeletion, WorktreeKeptReason, WorktreeState } from "@ivin/contracts/worktree"
import type { Session } from "@ivin/contracts/session"
import { Effect, Stream } from "effect"
import { logError } from "../../log/usecases/log-error.ts"
import { isDefaultBranch } from "../../worktree/rules/default-branch.ts"
import {
  type AgreedDeletion,
  innerFirst,
  keptReason,
} from "../../worktree/rules/worktree-deletion.ts"
import type { WorkingFolderWorktree } from "../../worktree/rules/workspace-folder.ts"
import { Git } from "../../worktree/usecases/git.ts"
import { WorkingFolders } from "../../worktree/usecases/working-folders.ts"
import { checkWorkingFolders } from "./check-working-folder.ts"
import { forgetFolder } from "./forget-folder.ts"
import {
  basesOf,
  type DeletableFolder,
  deletableFolders,
  placedActivities,
  readWorktreeState,
  useOf,
  type WorktreeRead,
} from "./read-worktree-state.ts"
import { WorktreeCleanup } from "./worktree-cleanup.ts"

const isListed = ({ repository, path }: WorkingFolderWorktree) =>
  Effect.gen(function* () {
    const entries = yield* (yield* Git).listWorktrees(repository)
    return entries.some((entry) => entry.path === path)
  }).pipe(Effect.orElseSucceed(() => true))

const removeWorktreeAndBranch = ({ worktree, base, tip, uncommittedFiles }: WorktreeRead) =>
  Effect.gen(function* () {
    const git = yield* Git
    const { repository, path, branch } = worktree
    // Without changes git still refuses, so a file added since the check is not lost.
    yield* git.removeWorktree(repository, path, { discardChanges: uncommittedFiles > 0 }).pipe(
      // Git forgets a worktree even when one of its files cannot be deleted.
      Effect.catch((error) =>
        Effect.flatMap(isListed(worktree), (listed) =>
          listed ? Effect.fail(error) : logError(`delete every file of ${path}`, error),
        ),
      ),
    )
    if (branch === null || tip === null || isDefaultBranch(branch, base)) return []
    return yield* git.deleteBranch(repository, branch, tip).pipe(
      Effect.as([] as string[]),
      Effect.catch((error) =>
        logError(`delete the branch ${branch}`, error).pipe(Effect.as([branch])),
      ),
    )
  })

const markSessions = (sessions: readonly Session[]) =>
  Effect.gen(function* () {
    // Another project's sessions may have worked here too.
    for (const projectPath of new Set(sessions.map((session) => session.projectPath)))
      yield* checkWorkingFolders(
        projectPath,
        sessions.filter((session) => session.projectPath === projectPath),
      )
  })

const readNow = (folder: DeletableFolder) =>
  Effect.gen(function* () {
    const bases = yield* basesOf(folder.worktrees.map((w) => w.repository))
    return yield* readWorktreeState(folder, bases, yield* placedActivities())
  })

// Asked before any is removed, so that a working folder is not left with half its worktrees.
const lockReasonOf = (worktrees: readonly WorkingFolderWorktree[]) =>
  Effect.gen(function* () {
    const git = yield* Git
    for (const { repository, path } of worktrees) {
      const entries = yield* git.listWorktrees(repository)
      const reason = entries.find((entry) => entry.path === path)?.lockReason ?? null
      if (reason !== null) return reason
    }
    return null
  })

const deleteWorktree = (projectPath: string, agreed: AgreedDeletion) =>
  Effect.gen(function* () {
    const { path } = agreed
    const files = yield* WorkingFolders
    const branchesKept: string[] = []
    const deleted = (folderLeft: boolean): WorktreeDeletion => ({
      _tag: "deleted",
      path,
      branchesKept,
      folderLeft,
    })
    const kept = (
      reason: WorktreeKeptReason,
      worktree: WorktreeState | null,
    ): WorktreeDeletion => ({
      _tag: "kept",
      path,
      branchesKept,
      reason,
      worktree,
    })
    const find = deletableFolders(projectPath).pipe(
      Effect.map((folders) => folders.find((folder) => folder.path === path)),
    )
    const folder = yield* find
    // The cleanup, or the user, removed it since.
    if (folder === undefined) return deleted(false)

    const now = yield* Effect.all({
      read: readNow(folder),
      lockReason: lockReasonOf(folder.worktrees),
    }).pipe(
      Effect.catch((error) => logError(`read the worktree ${path}`, error).pipe(Effect.as(null))),
    )
    if (now === null) return kept({ _tag: "unread" }, null)
    const { state, reads, sessions } = now.read
    // A tab may have opened, or an agent started, while git answered.
    const use = yield* useOf(folder, yield* placedActivities())
    const reason = keptReason(agreed, { ...state, use })
    if (reason !== null) return kept(reason, { ...state, use })
    if (now.lockReason !== null)
      return kept({ _tag: "locked", lockReason: now.lockReason }, { ...state, use })

    const deletedWorktrees: string[] = []
    for (const read of reads) {
      const refused = yield* removeWorktreeAndBranch(read).pipe(
        Effect.map((branches) => {
          branchesKept.push(...branches)
          deletedWorktrees.push(read.worktree.path.slice(path.length + 1))
          return null
        }),
        Effect.catch((error) =>
          logError(`remove the worktree ${read.worktree.path}`, error).pipe(
            Effect.as<WorktreeKeptReason>({
              _tag: "refused",
              gitMessage: error.message,
              deletedWorktrees,
            }),
          ),
        ),
      )
      if (refused === null) continue
      // Some of a working folder's worktrees may be gone.
      const left = yield* find
      const after = left && (yield* readNow(left).pipe(Effect.orElseSucceed(() => null)))
      return kept(refused, after?.state ?? null)
    }
    if (folder.ofWorkspace)
      yield* files
        .remove(path)
        .pipe(Effect.catch((error) => logError(`delete the folder ${path}`, error)))
    yield* forgetFolder(path)
    yield* markSessions(sessions)
    return deleted(yield* files.exists(path))
  })

export const deleteWorktrees = (projectPath: string, agreed: readonly AgreedDeletion[]) =>
  Stream.fromIterable(innerFirst(agreed)).pipe(
    Stream.mapEffect((worktree) =>
      Effect.flatMap(WorktreeCleanup, (cleanup) =>
        // A client that leaves must not stop git halfway through a folder.
        cleanup.exclusively(Effect.uninterruptible(deleteWorktree(projectPath, worktree))),
      ),
    ),
  )
