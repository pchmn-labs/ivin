import type { MethodArgs, MethodResult, Session } from "@ivin/plugin-api/server"
import { classifyGhFailure, GhError } from "../rules/gh-failure.ts"
import { readGraphqlResponse } from "../rules/graphql-response.ts"
import {
  batches,
  prStatusQuery,
  readPrStatuses,
  STATUS_BATCH,
} from "../rules/reference-statuses.ts"
import { runGh } from "./gh.ts"
import { readReferenceList, REFERENCES_FOR, repositoriesOf } from "./list-references.ts"
import { envFor } from "./project-account.ts"
import { pauseAccount, pauseOf } from "./rate-limit-pause.ts"
import { fresh, type GithubState } from "./state.ts"

// A batch that fails leaves the others' statuses, uncached.
const readStatuses = async (
  github: GithubState,
  session: Session,
  repo: string,
  numbers: ReadonlyArray<number>,
) => {
  const [owner, name] = repo.split("/")
  const account = (await envFor(github, session.projectPath))?.GH_TOKEN ?? ""
  if (pauseOf(github, account) !== null) throw new GhError({ kind: "rate-limit", detail: "" })
  const read = await Promise.allSettled(
    batches(numbers, STATUS_BATCH).map(async (batch) => {
      const result = await runGh(
        github,
        [
          "api",
          "-i",
          "graphql",
          "-f",
          `query=${prStatusQuery(batch)}`,
          "-f",
          `owner=${owner}`,
          "-f",
          `name=${name}`,
        ],
        session,
        { named: true },
      )
      const { data, failure, pausedUntil } = readGraphqlResponse(result, Date.now())
      if (pausedUntil !== null) await pauseAccount(github, account, pausedUntil)
      if (failure !== null) throw new GhError(failure)
      if (result.exitCode !== 0) throw new GhError(classifyGhFailure({ stderr: result.stderr }))
      return readPrStatuses(data)
    }),
  )
  const value = read.flatMap((batch) => (batch.status === "fulfilled" ? batch.value : []))
  if (read.every((batch) => batch.status === "fulfilled")) {
    github.statuses.set(repo, { value, at: Date.now() })
  }
  return value
}

const statusesIn = async (github: GithubState, session: Session, repo: string) => {
  const hit = fresh(github.statuses, repo, REFERENCES_FOR)
  if (hit !== undefined) return hit
  try {
    const open = await readReferenceList(github, session, repo, "pr", "open")
    return await readStatuses(
      github,
      session,
      repo,
      open.map((pr) => pr.number),
    )
  } catch (error) {
    if (!(error instanceof GhError)) throw error
    return []
  }
}

// The status of each open pull request of the repositories, for the composer's `#`.
export const readReferenceStatuses = async (
  github: GithubState,
  args: MethodArgs<"github.referenceStatuses">,
): Promise<MethodResult<"github.referenceStatuses">> => {
  const repositories = await repositoriesOf(github, args)
  const read = await Promise.all(
    repositories.map(async (entry) =>
      "repo" in entry
        ? (await statusesIn(github, entry.session, entry.repo)).map((status) => ({
            repository: entry.repo,
            ...status,
          }))
        : [],
    ),
  )
  return { statuses: read.flat() }
}
