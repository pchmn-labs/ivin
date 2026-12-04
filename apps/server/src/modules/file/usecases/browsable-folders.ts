import { type BrowsableFolder, FolderNotBrowsable, GitFailed } from "@ivin/contracts/file"
import { type Session, SessionNotFound } from "@ivin/contracts/session"
import { Effect } from "effect"
import { isWorkspaceFile } from "../../project/rules/workspace-file.ts"
import { SessionStore } from "../../session/usecases/session-store.ts"
import { Git } from "../../worktree/usecases/git.ts"
import { workspaceWorkingFolders } from "../../worktree/usecases/list-worktrees.ts"

// The checkout first, then its linked worktrees; a workspace's working folders. The session's
// working folder is always listed.
export const browsableFoldersOf = (session: Session) =>
  Effect.gen(function* () {
    const found: BrowsableFolder[] = isWorkspaceFile(session.projectPath)
      ? (yield* workspaceWorkingFolders(session.projectPath).pipe(
          Effect.mapError(({ gitMessage }) => new GitFailed({ sessionId: session.id, gitMessage })),
        )).map(({ path, branch }) => ({ path, branch }))
      : (yield* (yield* Git)
          .listWorktrees(session.projectPath)
          .pipe(
            Effect.mapError(
              ({ message }) => new GitFailed({ sessionId: session.id, gitMessage: message }),
            ),
          ))
          .filter((entry) => !entry.prunable)
          .map(({ path, branch }) => ({ path, branch }))
    if (found.some(({ path }) => path === session.workingFolder)) return found
    return [...found, { path: session.workingFolder, branch: session.branch }]
  })

export const listBrowsableFolders = (sessionId: string) =>
  Effect.gen(function* () {
    const session = yield* (yield* SessionStore).findById(sessionId)
    if (session === null) return yield* new SessionNotFound({ sessionId })
    return yield* browsableFoldersOf(session)
  })

// The session, or with `folder` another than its working folder, the session as if it worked there.
export const sessionIn = (sessionId: string, folder: string | undefined) =>
  Effect.gen(function* () {
    const session = yield* (yield* SessionStore).findById(sessionId)
    if (session === null) return yield* new SessionNotFound({ sessionId })
    // A client that does not know the working folder yet sends "".
    if (folder === undefined || folder === "" || folder === session.workingFolder) return session
    const browsable = yield* browsableFoldersOf(session).pipe(
      Effect.orElseSucceed(() => [] as BrowsableFolder[]),
    )
    const target = browsable.find(({ path }) => path === folder)
    if (target === undefined) return yield* new FolderNotBrowsable({ sessionId, folder })
    return {
      ...session,
      workingFolder: folder,
      branch: target.branch,
      // Stops a workspace's working folder from reading as the unstarted project folders.
      inWorktree: isWorkspaceFile(session.projectPath) || folder !== session.projectPath,
    }
  })
