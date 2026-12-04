import { FolderNotBrowsable, type BrowsableFolder } from "@ivin/contracts/file"
import { SessionNotFound } from "@ivin/contracts/session"
import { Effect } from "effect"
import { isWorkspaceFile } from "../../project/rules/workspace-file.ts"
import { SessionStore } from "../../session/usecases/session-store.ts"
import { browsableFoldersOf } from "./list-browsable-folders.ts"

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
