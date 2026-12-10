import type { Session } from "@ivin/plugin-api/server"
import { readRepoView, type RepoInfo } from "../rules/branch-pr.ts"
import { classifyGhFailure, GhError } from "../rules/gh-failure.ts"
import { envFor } from "./project-account.ts"
import { fresh, type GithubState } from "./state.ts"

// Runs as the project's account when it has one.
export const gh = async (
  github: GithubState,
  args: ReadonlyArray<string>,
  session: Session,
): Promise<string> => {
  const env = await envFor(github, session.projectPath)
  let result
  try {
    result = await github.ctx.exec("gh", args, {
      cwd: session.workingFolder,
      ...(env === undefined ? {} : { env }),
    })
  } catch (error) {
    throw new GhError(
      classifyGhFailure({ rejected: error instanceof Error ? error.message : String(error) }),
    )
  }
  if (result.exitCode !== 0) throw new GhError(classifyGhFailure({ stderr: result.stderr }))
  return result.stdout
}

// null: the folder has no GitHub repository.
export const repoOf = async (github: GithubState, session: Session): Promise<RepoInfo | null> => {
  const cached = fresh(github.repos, session.workingFolder)
  if (cached !== undefined) return cached
  let repo: RepoInfo | null
  try {
    repo = readRepoView(
      await gh(github, ["repo", "view", "--json", "owner,defaultBranchRef,nameWithOwner"], session),
    )
  } catch (error) {
    if (error instanceof GhError && error.failure.kind === "no-repo") repo = null
    else throw error
  }
  github.repos.set(session.workingFolder, { value: repo, at: Date.now() })
  return repo
}
