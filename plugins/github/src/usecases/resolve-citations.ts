import type { Json, Session } from "@ivin/plugin-api/server"
import { readIssueData, readPrData } from "../rules/annotation-data.ts"
import { GhError } from "../rules/gh-failure.ts"
import { githubIssueUrl, githubPrUrl } from "../rules/github-url.ts"
import { readCitation, sessionTarget } from "../rules/session-annotations.ts"
import { isRecord } from "../rules/is-record.ts"
import { gh, repoOf } from "./gh.ts"
import { report, type GithubState } from "./state.ts"
import { adoptPr } from "./adopt-pr.ts"

// Citations resolved before roles existed were stored as `referenced`, which reads as related.
const backfillRoles = async (
  github: GithubState,
  session: Session,
  numbers: ReadonlySet<number>,
) => {
  if (numbers.size === 0 || github.rolesBackfilled.has(session.id)) return
  const repo = await repoOf(github, session)
  if (repo === null) return
  const tail = `/${repo.nameWithOwner.toLowerCase()}/`
  for (const kind of ["pr", "issue"] as const) {
    for (const annotation of await github.ctx.annotations.list(sessionTarget(session.id), kind)) {
      const data = kind === "pr" ? readPrData(annotation.data) : readIssueData(annotation.data)
      if (
        data !== null &&
        data.relation === "referenced" &&
        data.role === undefined &&
        data.url.toLowerCase().includes(tail) &&
        numbers.has(Number(data.url.slice(data.url.lastIndexOf("/") + 1)))
      ) {
        await github.ctx.annotations.add(sessionTarget(session.id), {
          kind,
          data: { ...data, role: "subject" },
        })
      }
    }
  }
  github.rolesBackfilled.add(session.id)
}

// Turns each issue number the session cites into the issue or pull request it names.
export const resolveCitations = async (github: GithubState, session: Session) => {
  const { ctx } = github
  const citations = await ctx.annotations.listAll(sessionTarget(session.id), "citation")
  const numbers = [...new Set(citations.map(readCitation).filter((number) => number !== null))]
  if (numbers.length === 0) return
  const key = `citations:${session.id}`
  const stored = await ctx.storage.get(key)
  const done = new Set(Array.isArray(stored) ? stored : [])
  await backfillRoles(github, session, new Set(numbers.filter((number) => done.has(number))))
  for (const number of numbers) {
    if (done.has(number)) continue
    try {
      const repo = await repoOf(github, session)
      if (repo !== null) {
        const issue: unknown = JSON.parse(
          await gh(github, ["api", `repos/${repo.nameWithOwner}/issues/${number}`], session),
        )
        const link = isRecord(issue) && typeof issue.html_url === "string" ? issue.html_url : ""
        if (isRecord(issue) && issue.pull_request !== undefined && issue.pull_request !== null) {
          const url = githubPrUrl(link)
          if (url !== null) await adoptPr(github, session, url, "referenced", { role: "subject" })
        } else {
          const url = githubIssueUrl(link)
          const held = await ctx.annotations.list(sessionTarget(session.id), "issue")
          const exists = held.some(
            (annotation) => isRecord(annotation.data) && annotation.data.url === url,
          )
          if (url !== null && !exists) {
            await ctx.annotations.add(sessionTarget(session.id), {
              kind: "issue",
              data: { url, relation: "referenced", role: "subject" },
            })
          }
        }
      }
    } catch (error) {
      const kind = error instanceof GhError ? error.failure.kind : "other"
      if (kind !== "not-found" && kind !== "no-repo") {
        report(`citation #${number}`, error)
        continue
      }
    }
    done.add(number)
    await ctx.storage.set(key, [...done] as Json)
  }
}
