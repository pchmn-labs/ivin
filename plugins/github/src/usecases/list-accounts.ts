import { isNotLoggedIn, parseAuthStatus } from "../rules/auth-status.ts"
import { classifyGhFailure, failureMessage } from "../rules/gh-failure.ts"
import type { GithubState } from "./state.ts"

// The accounts gh is logged in to, for the settings.
export const listAccounts = async ({ ctx }: GithubState) => {
  let result
  try {
    result = await ctx.exec("gh", ["auth", "status"])
  } catch (error) {
    const failure = classifyGhFailure({ rejected: String(error) })
    return {
      error: failureMessage(failure),
      ...(failure.kind === "missing" && { missing: true }),
    }
  }
  const output = `${result.stdout}\n${result.stderr}`
  const accounts = parseAuthStatus(output)
  if (accounts.length === 0 && !isNotLoggedIn(output)) {
    return { error: failureMessage(classifyGhFailure({ stderr: result.stderr })) }
  }
  return {
    accounts: accounts.map(({ host, login, active }) => ({ host, login, active })),
  }
}
