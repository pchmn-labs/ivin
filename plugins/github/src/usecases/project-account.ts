import type { MethodArgs } from "@ivin/plugin-api/server"
import { classifyGhFailure, GhError } from "../rules/gh-failure.ts"
import { isRecord } from "../rules/is-record.ts"
import { fresh, type GithubState } from "./state.ts"

const ACCOUNT_SETTING = "ivin.githubUser"

const accountKey = (projectPath: string) => `account:${projectPath}`

const readAccountFromGitConfig = async (
  { ctx }: GithubState,
  projectPath: string,
): Promise<string | null> => {
  try {
    const result = await ctx.exec("git", ["-C", projectPath, "config", "--local", ACCOUNT_SETTING])
    return result.exitCode === 0 && result.stdout.trim() !== "" ? result.stdout.trim() : null
  } catch {
    return null
  }
}

export const readProjectAccount = async (
  github: GithubState,
  projectPath: string,
): Promise<string | null> => {
  const stored = await github.ctx.storage.get(accountKey(projectPath))
  const login =
    isRecord(stored) && (typeof stored.login === "string" || stored.login === null)
      ? stored.login
      : await readAccountFromGitConfig(github, projectPath)
  github.projectAccounts.set(projectPath, { value: login, at: Date.now() })
  return login
}

export const setProjectAccount = async (
  github: GithubState,
  { projectPath, login }: MethodArgs<"github.setProjectAccount">,
) => {
  await github.ctx.storage.set(accountKey(projectPath), { login })
  github.projectAccounts.set(projectPath, { value: login, at: Date.now() })
  // A pull request may wait for the end of the previous account's pause.
  for (const pr of github.watched.values()) pr.dueAt = 0
  return { login }
}

const readToken = async (github: GithubState, login: string): Promise<string> => {
  let result
  try {
    result = await github.ctx.exec("gh", [
      "auth",
      "token",
      "--hostname",
      "github.com",
      "--user",
      login,
    ])
  } catch (error) {
    throw new GhError(
      classifyGhFailure({ rejected: error instanceof Error ? error.message : String(error) }),
    )
  }
  const token = result.stdout.trim()
  if (result.exitCode !== 0 || token === "") {
    throw new GhError({ kind: "not-logged-in", detail: result.stderr.trim() })
  }
  github.tokens.set(login, { value: token, at: Date.now() })
  return token
}

// Fails with a `GhError` when gh holds no token for the account.
export const requireToken = async (github: GithubState, login: string): Promise<string> =>
  fresh(github.tokens, login) ?? (await readToken(github, login))

const tokenOf = async (github: GithubState, login: string): Promise<string | null> => {
  const cached = fresh(github.tokens, login)
  if (cached !== undefined) return cached
  try {
    return await readToken(github, login)
  } catch {
    github.tokens.set(login, { value: null, at: Date.now() })
    return null
  }
}

// Null: gh's active account.
export const projectLogin = async (
  github: GithubState,
  projectPath: string,
): Promise<string | null> =>
  fresh(github.projectAccounts, projectPath) ?? (await readProjectAccount(github, projectPath))

export const envFor = async (
  github: GithubState,
  projectPath: string,
): Promise<{ readonly GH_TOKEN: string } | undefined> => {
  const login = await projectLogin(github, projectPath)
  if (login === null) return undefined
  const token = await tokenOf(github, login)
  return token === null ? undefined : { GH_TOKEN: token }
}

// Not cached: `gh auth switch` changes it at any time.
export const activeToken = async ({ ctx }: GithubState): Promise<string> => {
  try {
    const result = await ctx.exec("gh", ["auth", "token", "--hostname", "github.com"])
    return result.exitCode === 0 ? result.stdout.trim() : ""
  } catch {
    return ""
  }
}

// The token to run a query with and to pause, gh's active account's when the project names none; "" lets gh say what is wrong.
export const queryToken = async (github: GithubState, projectPath: string): Promise<string> =>
  (await envFor(github, projectPath))?.GH_TOKEN ?? (await activeToken(github))
