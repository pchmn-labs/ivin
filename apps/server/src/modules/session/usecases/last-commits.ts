import type { Session } from "@ivin/contracts/session"
import { Effect } from "effect"
import { isWorkspaceFile } from "../../project/rules/workspace-file.ts"
import { ProjectStore } from "../../project/usecases/project-store.ts"
import { isInside } from "../../worktree/rules/worktree-removal.ts"
import { Git, GitError } from "../../worktree/usecases/git.ts"

// The last commit of the session's working folder by repository: the project's alone, or each of a
// workspace's repositories with a worktree or its checkout in that folder.
export const lastCommitsOf = (session: Session) =>
  Effect.gen(function* () {
    const git = yield* Git
    const commits = new Map<string, string>()
    if (!isWorkspaceFile(session.projectPath)) {
      const commit = yield* git.headCommit(session.workingFolder)
      if (commit !== null) commits.set(session.projectPath, commit)
    } else {
      for (const folder of (yield* (yield* ProjectStore).folders(session.projectPath)) ?? []) {
        if ((yield* git.gitDir(folder)) === null) continue
        const worktree = (yield* git.listWorktrees(folder)).find(({ path }) =>
          isInside(path, session.workingFolder),
        )
        const commit = worktree === undefined ? null : yield* git.headCommit(worktree.path)
        if (commit !== null) commits.set(folder, commit)
      }
    }
    if (commits.size === 0)
      return yield* new GitError({ message: `${session.workingFolder} has no commit.` })
    return commits
  })
