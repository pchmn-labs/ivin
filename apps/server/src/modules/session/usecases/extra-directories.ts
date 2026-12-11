import type { Session } from "@ivin/contracts/session"
import { Effect } from "effect"
import { isWorkspaceFile } from "../../project/rules/workspace-file.ts"
import { ProjectStore } from "../../project/usecases/project-store.ts"
import { Git } from "../../worktree/usecases/git.ts"
import { listCheckoutWorktreesOrNone } from "../../worktree/usecases/list-worktrees.ts"
import { sessionProjectFolder } from "./session-project-folder.ts"

// On one project folder's checkout or worktree the other project folders; on a working folder of
// several repositories its worktrees and the non-repositories.
export const extraDirectoriesOf = (session: Session) =>
  Effect.gen(function* () {
    const isInside = (path: string) => path.startsWith(`${session.workingFolder}/`)
    if (!isWorkspaceFile(session.projectPath)) return []
    const folders = (yield* (yield* ProjectStore).folders(session.projectPath)) ?? []
    if (!session.inWorktree) {
      return folders.filter((folder) => folder !== session.workingFolder && !isInside(folder))
    }
    const own = yield* sessionProjectFolder(session)
    if (own !== null) return folders.filter((folder) => folder !== own)
    const git = yield* Git
    const directories: string[] = []
    for (const folder of folders) {
      if ((yield* git.gitDir(folder)) === null) {
        directories.push(folder)
        continue
      }
      const inside = (yield* listCheckoutWorktreesOrNone(folder)).find((worktree) =>
        isInside(worktree.path),
      )
      if (inside) directories.push(inside.path)
    }
    return directories
  })
