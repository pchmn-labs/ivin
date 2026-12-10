import type { Json } from "@ivin/plugin-api/server"
import { isRecord } from "../rules/is-record.ts"
import { fresh, type GithubState } from "./state.ts"

const ACCOUNT_SETTING = "ivin.githubUser"
const LOGIN = /^[A-Za-z0-9_][\w.-]*$/

const accountKey = (projectPath: string) => `account:${projectPath}`

export const projectPathOf = (args: Json): string => {
  if (isRecord(args) && typeof args.projectPath === "string" && args.projectPath !== "") {
    return args.projectPath
  }
  throw new Error("A project path is required.")
}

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

export const setProjectAccount = async (github: GithubState, args: Json) => {
  const projectPath = projectPathOf(args)
  const login = isRecord(args) ? args.login : undefined
  if (login !== null && (typeof login !== "string" || !LOGIN.test(login))) {
    throw new Error("The account must be a gh login or null.")
  }
  await github.ctx.storage.set(accountKey(projectPath), { login })
  github.projectAccounts.set(projectPath, { value: login, at: Date.now() })
  return { login }
}

const tokenOf = async (github: GithubState, login: string): Promise<string | null> => {
  const cached = fresh(github.tokens, login)
  if (cached !== undefined) return cached
  let token: string | null = null
  try {
    const result = await github.ctx.exec("gh", [
      "auth",
      "token",
      "--hostname",
      "github.com",
      "--user",
      login,
    ])
    if (result.exitCode === 0 && result.stdout.trim() !== "") token = result.stdout.trim()
  } catch {
    token = null
  }
  github.tokens.set(login, { value: token, at: Date.now() })
  return token
}

export const envFor = async (
  github: GithubState,
  projectPath: string,
): Promise<{ readonly GH_TOKEN: string } | undefined> => {
  const login =
    fresh(github.projectAccounts, projectPath) ?? (await readProjectAccount(github, projectPath))
  if (login === null) return undefined
  const token = await tokenOf(github, login)
  return token === null ? undefined : { GH_TOKEN: token }
}
