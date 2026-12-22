import { type Json, type MethodArgs, MethodError } from "@ivin/plugin-api/server"
import { GhError, queryFailure } from "../rules/gh-failure.ts"
import { readGraphqlResponse } from "../rules/graphql-response.ts"
import { queryRefusal } from "../rules/query-refusal.ts"
import { runGhWithToken } from "./gh.ts"
import { activeToken, projectLogin, requireToken } from "./project-account.ts"
import { pauseAccount, pauseOf } from "./rate-limit-pause.ts"
import type { GithubState } from "./state.ts"

const rateLimited = (until: number) =>
  new MethodError(
    "rate_limited",
    `GitHub's rate limit is reached for this account until ${new Date(until).toLocaleTimeString([], { timeStyle: "short" })}.`,
    { until },
  )

const messageOf = (error: Record<string, unknown>) =>
  typeof error.message === "string" ? error.message : "GitHub gave no message"

export const runQuery = async (
  github: GithubState,
  { projectPath, query, variables = {} }: MethodArgs<"github.query">,
): Promise<{ readonly [field: string]: Json }> => {
  const refusal = queryRefusal(query)
  if (refusal !== null) throw new MethodError("not_a_query", refusal)
  const login = await projectLogin(github, projectPath)
  try {
    const token = login === null ? await activeToken(github) : await requireToken(github, login)
    const paused = pauseOf(github, token)
    if (paused !== null) throw rateLimited(paused)
    // gh's own fields cannot carry every JSON value, and one that starts with `@` would read a file.
    const result = await runGhWithToken(
      github,
      ["api", "-i", "graphql", "--input", "-"],
      token,
      JSON.stringify({ query, variables }),
    )
    const { data, errors, failure, pausedUntil } = readGraphqlResponse(result, Date.now())
    if (pausedUntil !== null) pauseAccount(github, token, pausedUntil)
    if (failure?.kind === "rate-limit" && pausedUntil !== null) throw rateLimited(pausedUntil)
    if (errors.length > 0) {
      throw new MethodError(
        "graphql_errors",
        `GitHub refused the query: ${errors.map(messageOf).join("; ")}`,
        { errors: errors as Json, data: data as Json },
      )
    }
    if (failure !== null || data === null) {
      throw new GhError(failure ?? { kind: "other", detail: "" })
    }
    return data as { readonly [field: string]: Json }
  } catch (error) {
    throw error instanceof GhError
      ? new Error(queryFailure(error.failure, login), { cause: error })
      : error
  }
}
