import { PathOutsideWorkingFolder } from "@ivin/contracts/file"
import { ProjectNotTrusted } from "@ivin/contracts/project"
import { SessionNotFound, WorkingFolderDeleted } from "@ivin/contracts/session"
import { TerminalFolderNotFound } from "@ivin/contracts/terminal"
import { Effect } from "effect"
import { isWithin, relativeNames } from "../../../shared/rules/folder-path.ts"
import { ProjectStore } from "../../project/usecases/project-store.ts"
import { awaitsWorkspaceFolder } from "../../session/rules/workspace-start.ts"
import { sessionFolderTrusted } from "../../session/usecases/session-trust.ts"
import { SessionStore } from "../../session/usecases/session-store.ts"
import { checkoutStart } from "../../worktree/rules/workspace-folder.ts"
import { WorkingFolders } from "../../worktree/usecases/working-folders.ts"
import { Terminals } from "./terminals.ts"

export const openTerminal = (sessionId: string, cols: number, rows: number, subfolder?: string) =>
  Effect.gen(function* () {
    const session = yield* (yield* SessionStore).findById(sessionId)
    if (session === null || session.archivedAt !== null) {
      return yield* new SessionNotFound({ sessionId })
    }
    // A workspace session that has not started is on its first project folder.
    const folders = (yield* (yield* ProjectStore).folders(session.projectPath)) ?? []
    const folder = awaitsWorkspaceFolder(session)
      ? (checkoutStart(folders)?.cwd ?? session.workingFolder)
      : session.workingFolder
    const working = yield* WorkingFolders
    if (!(yield* working.exists(folder))) {
      return yield* new WorkingFolderDeleted({ sessionId })
    }
    if (!(yield* sessionFolderTrusted(session)))
      return yield* new ProjectNotTrusted({ path: folder })
    let cwd = folder
    const names = subfolder === undefined ? [] : relativeNames(subfolder)
    if (names === null) return yield* new PathOutsideWorkingFolder({ sessionId, path: subfolder! })
    if (names.length > 0) {
      const root = yield* working.realFolder(folder)
      const inside = yield* working.realFolder([folder, ...names].join("/"))
      if (inside === null) return yield* new TerminalFolderNotFound({ sessionId, path: subfolder! })
      if (root === null || !isWithin(root, inside))
        return yield* new PathOutsideWorkingFolder({ sessionId, path: subfolder! })
      cwd = inside
    }
    return yield* (yield* Terminals).open({
      sessionId,
      projectPath: session.projectPath,
      folder: cwd,
      cols,
      rows,
    })
  })
