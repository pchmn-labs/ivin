import type { WorktreeDeletion, WorktreeKeptReason, WorktreeState } from "@ivin/contracts/worktree"
import { Effect, Stream } from "effect"
import { logError } from "../../log/usecases/log-error.ts"
import { isDefaultBranch } from "../../worktree/rules/default-branch.ts"
import {
  type AgreedDeletion,
  innerFirst,
  keptReason,
} from "../../worktree/rules/worktree-deletion.ts"
import { isInside } from "../../worktree/rules/worktree-removal.ts"
import { Git, type GitError } from "../../worktree/usecases/git.ts"
import { WorkingFolders } from "../../worktree/usecases/working-folders.ts"
import { checkWorkingFolders } from "./check-working-folder.ts"
import { forgetFolder } from "./forget-folder.ts"
import {
  basesOf,
  type DeletableFolder,
  deletableFolders,
  readWorktreeState,
  useOf,
  type WorktreeRead,
} from "./read-worktree-state.ts"
import { sessionActivities } from "./session-activities.ts"
import { WorktreeCleanup } from "./worktree-cleanup.ts"

const refusal = ({ message }: GitError): WorktreeKeptReason => ({
  _tag: "refused",
  gitMessage: message,
  locked: /\blocked\b/.test(message),
})

const removeWorktreeAndBranch = ({ worktree, base, tip, uncommittedFiles }: WorktreeRead) =>
  Effect.gen(function* () {
    const git = yield* Git
    const { repository, path, branch } = worktree
    // Without changes git still refuses, so a file added since the check is not lost.
    yield* git.removeWorktree(repository, path, { discardChanges: uncommittedFiles > 0 })
    if (branch === null || tip === null || isDefaultBranch(branch, base)) return []
    return yield* git.deleteBranch(repository, branch, tip).pipe(
      Effect.as([] as string[]),
      Effect.catch((error) =>
        logError(`delete the branch ${branch}`, error).pipe(Effect.as([branch])),
      ),
    )
  })

const markSessions = (path: string) =>
  Effect.gen(function* () {
    const sessions = (yield* sessionActivities())
      .map(({ session }) => session)
      .filter((session) => isInside(session.workingFolder, path))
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
    return yield* readWorktreeState(folder, bases, yield* sessionActivities())
  })

const deleteWorktree = (projectPath: string, agreed: AgreedDeletion) =>
  Effect.gen(function* () {
    const { path } = agreed
    const deleted = (branchesKept: readonly string[]): WorktreeDeletion => ({
      _tag: "deleted",
      path,
      branchesKept,
    })
    const kept = (reason: WorktreeKeptReason, worktree: WorktreeState | null) =>
      Effect.succeed<WorktreeDeletion>({ _tag: "kept", path, reason, worktree })
    const find = deletableFolders(projectPath).pipe(
      Effect.map((folders) => folders.find((folder) => folder.path === path)),
    )
    const folder = yield* find
    // The cleanup, or the user, removed it since.
    if (folder === undefined) return deleted([])

    const now = yield* readNow(folder).pipe(
      Effect.catch((error) => logError(`read the worktree ${path}`, error).pipe(Effect.as(null))),
    )
    if (now === null) return yield* kept({ _tag: "unread" }, null)
    const { state, reads } = now
    // A tab may have opened, or an agent started, while git answered.
    const use = yield* useOf(path, yield* sessionActivities())
    const reason = keptReason(agreed, { ...state, use })
    if (reason !== null) return yield* kept(reason, { ...state, use })

    const branchesKept: string[] = []
    for (const read of reads) {
      const refused = yield* removeWorktreeAndBranch(read).pipe(
        Effect.map((branches) => {
          branchesKept.push(...branches)
          return null
        }),
        Effect.catch((error) =>
          logError(`remove the worktree ${read.worktree.path}`, error).pipe(
            Effect.as(refusal(error)),
          ),
        ),
      )
      if (refused === null) continue
      // Some of a working folder's worktrees may be gone.
      const left = yield* find
      const after = left && (yield* readNow(left).pipe(Effect.orElseSucceed(() => null)))
      return yield* kept(refused, after?.state ?? null)
    }
    if (folder.ofWorkspace) yield* (yield* WorkingFolders).remove(path)
    yield* forgetFolder(path)
    yield* markSessions(path)
    return deleted(branchesKept)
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
