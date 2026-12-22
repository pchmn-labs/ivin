import type { ExecResult, Session } from "@ivin/plugin-api/server"
import { readRepoView, type RepoInfo } from "../rules/branch-pr.ts"
import { classifyGhFailure, GhError } from "../rules/gh-failure.ts"
import { envFor } from "./project-account.ts"
import { fresh, type GithubState } from "./state.ts"

// A workspace project's path is its `.code-workspace` file, where no command can run.
const projectFolderOf = (path: string) =>
  path.endsWith(".code-workspace") ? path.slice(0, path.lastIndexOf("/")) || "/" : path

// Runs as the project's account when it has one. `named`: the arguments name the repository or the
// URL, so a deleted working folder's command runs in the project folder instead.
export const runGh = async (
  github: GithubState,
  args: ReadonlyArray<string>,
  session: Session,
  { named = false, token }: { readonly named?: boolean; readonly token?: string } = {},
): Promise<ExecResult> => {
  const env =
    token === undefined
      ? await envFor(github, session.projectPath)
      : token === ""
        ? undefined
        : { GH_TOKEN: token }
  try {
    return await github.ctx.exec("gh", args, {
      cwd:
        named && session.workingFolderDeleted
          ? projectFolderOf(session.projectPath)
          : session.workingFolder,
      ...(env === undefined ? {} : { env }),
    })
  } catch (error) {
    throw new GhError(
      classifyGhFailure({ rejected: error instanceof Error ? error.message : String(error) }),
    )
  }
}

// Runs gh without a working folder, for commands that name every repository on the command line.
export const runGhWithToken = async (
  github: GithubState,
  args: ReadonlyArray<string>,
  token: string,
  input?: string,
): Promise<ExecResult> => {
  try {
    return await github.ctx.exec("gh", args, {
      ...(token !== "" && { env: { GH_TOKEN: token } }),
      ...(input !== undefined && { input }),
    })
  } catch (error) {
    throw new GhError(
      classifyGhFailure({ rejected: error instanceof Error ? error.message : String(error) }),
    )
  }
}

export const gh = async (
  github: GithubState,
  args: ReadonlyArray<string>,
  session: Session,
  options: { readonly named?: boolean } = {},
): Promise<string> => {
  const result = await runGh(github, args, session, options)
  if (result.exitCode !== 0) throw new GhError(classifyGhFailure({ stderr: result.stderr }))
  return result.stdout
}

const REPO_FAILURE_KEPT_FOR = 3 * 60_000

// null: the folder has no GitHub repository. `retry`: what the user asks runs gh again after a failure.
export const repoOf = async (
  github: GithubState,
  session: Session,
  { retry = false }: { readonly retry?: boolean } = {},
): Promise<RepoInfo | null> => {
  const cached = fresh(github.repos, session.workingFolder)
  if (cached !== undefined) return cached
  const failed = retry
    ? undefined
    : fresh(github.repoFailures, session.workingFolder, REPO_FAILURE_KEPT_FOR)
  if (failed !== undefined) throw failed
  let repo: RepoInfo | null
  try {
    repo = readRepoView(
      await gh(github, ["repo", "view", "--json", "owner,defaultBranchRef,nameWithOwner"], session),
    )
  } catch (error) {
    if (error instanceof GhError && error.failure.kind === "no-repo") repo = null
    else {
      github.repoFailures.set(session.workingFolder, { value: error, at: Date.now() })
      throw error
    }
  }
  github.repoFailures.delete(session.workingFolder)
  github.repos.set(session.workingFolder, { value: repo, at: Date.now() })
  return repo
}
