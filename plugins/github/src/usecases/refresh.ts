import type { Json } from "@ivin/plugin-api/server"
import { prUrlOf, sessionTarget } from "../rules/holders.ts"
import { isRecord } from "../rules/is-record.ts"
import { openIssueUrls, refreshIssues } from "./refresh-issues.ts"
import type { GithubState } from "./state.ts"
import { REFRESH_AFTER, refreshPrs } from "./watch-prs.ts"

// Reads again the pull requests and issues of one session, or of every session.
export const refresh = async (github: GithubState, args: Json) => {
  const { ctx } = github
  const sessionId = isRecord(args) && typeof args.sessionId === "string" ? args.sessionId : null
  if (sessionId === null) {
    await Promise.all([
      refreshPrs(github, github.watched.keys()),
      refreshIssues(github, await openIssueUrls(github, await ctx.sessions.list()), REFRESH_AFTER),
    ])
    return null
  }
  const links = await ctx.annotations.listAll(sessionTarget(sessionId), "pr")
  const session = await ctx.sessions.get(sessionId)
  await Promise.all([
    refreshPrs(github, new Set(links.map(prUrlOf).filter((url) => url !== null))),
    refreshIssues(
      github,
      await openIssueUrls(github, session === undefined ? [] : [session]),
      REFRESH_AFTER,
    ),
  ])
  return null
}
