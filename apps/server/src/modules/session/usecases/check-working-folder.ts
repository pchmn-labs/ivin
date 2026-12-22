import type { Session } from "@ivin/contracts/session"
import { Effect } from "effect"
import { isWorkspaceFile } from "../../project/rules/workspace-file.ts"
import { WorkingFolders } from "../../worktree/usecases/working-folders.ts"
import { linkedWorktrees } from "../../worktree/rules/linked-worktrees.ts"
import { isInside } from "../../worktree/rules/worktree-removal.ts"
import { Git } from "../../worktree/usecases/git.ts"
import { SessionFeed } from "./session-feed.ts"
import { SessionStore } from "./session-store.ts"

const toCheck = (session: Session) => session.inWorktree && !session.workingFolderDeleted

const markDeleted = (deleted: readonly Session[]) =>
  Effect.gen(function* () {
    const store = yield* SessionStore
    const feed = yield* SessionFeed
    const marked = new Set<string>()
    for (const { id, workingFolder } of deleted) {
      if (!(yield* store.markWorkingFolderDeleted(id, workingFolder))) continue
      marked.add(id)
      yield* feed.publish(id)
    }
    return marked
  })

// Before the folder is removed, so that no agent runs in one left half removed.
export const markWorkingFolderLost = (path: string) =>
  Effect.gen(function* () {
    const sessions = yield* (yield* SessionStore).listAll
    yield* markDeleted(
      sessions.filter(
        (session) => isInside(session.workingFolder, path) && !session.workingFolderDeleted,
      ),
    )
  })

// Sessions of one project, so one `git worktree list` answers for all of them.
export const checkWorkingFolders = (projectPath: string, sessions: readonly Session[]) =>
  Effect.gen(function* () {
    const checked = sessions.filter(toCheck)
    if (checked.length === 0) return new Set<string>()
    if (isWorkspaceFile(projectPath)) {
      // No repository lists the folder: it is deleted when it is gone from the disk.
      const files = yield* WorkingFolders
      const gone: Session[] = []
      for (const session of checked)
        if (!(yield* files.exists(session.workingFolder))) gone.push(session)
      return yield* markDeleted(gone)
    }
    const entries = yield* (yield* Git).listWorktrees(projectPath).pipe(
      // The mark is only lifted by a pick, so a git failure must not set it.
      Effect.tapError((error) =>
        Effect.logWarning(`could not list the worktrees of ${projectPath}`, error),
      ),
      Effect.orElseSucceed(() => null),
    )
    if (!entries) return new Set<string>()
    const listed = new Set(linkedWorktrees(projectPath, entries).map((w) => w.path))
    return yield* markDeleted(checked.filter((session) => !listed.has(session.workingFolder)))
  })

export const checkWorkingFolder = (session: Session) =>
  checkWorkingFolders(session.projectPath, [session]).pipe(
    Effect.map((deleted) =>
      deleted.has(session.id) ? { ...session, workingFolderDeleted: true } : session,
    ),
  )
