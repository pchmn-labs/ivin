import { readPrData } from "../rules/annotation-data.ts"
import { prUrlOf, sessionTarget } from "../rules/session-annotations.ts"
import { isFinished } from "../rules/pr-status.ts"
import { lookUpBranchPr } from "./look-up-branch-pr.ts"
import { openIssueUrls, refreshIssues } from "./refresh-issues.ts"
import { resolveCitations } from "./resolve-citations.ts"
import { dropExpired, report, type GithubState } from "./state.ts"
import { watchPr } from "./watch-prs.ts"

const ISSUE_EVERY = 10 * 60_000

const sweep = async (github: GithubState) => {
  const { ctx } = github
  const sessions = await ctx.sessions.list()
  for (const session of sessions) {
    // Its branch and citations need its folder; the pull requests it holds do not.
    if (!session.workingFolderDeleted)
      await lookUpBranchPr(github, session).catch((error) => report("branch lookup", error))
    const links = await ctx.annotations.listAll(sessionTarget(session.id), "pr")
    for (const link of links) {
      const url = prUrlOf(link)
      if (url === null || github.finished.has(url)) continue
      const over = links.some(
        (other) => prUrlOf(other) === url && isFinished(readPrData(other.data)?.state),
      )
      if (over) github.finished.add(url)
      else watchPr(github, url)
    }
    if (!session.workingFolderDeleted)
      await resolveCitations(github, session).catch((error) => report("citations", error))
  }
  await refreshIssues(github, await openIssueUrls(github, sessions), ISSUE_EVERY)
  dropExpired(github)
}

// A sweep asked for while one runs joins it: the poll's first tick comes while the start's sweep runs.
export const sweepOnce = (github: GithubState): Promise<void> => {
  const state = github.sweep
  if (state.running !== null) return state.running
  state.running = sweep(github)
    .catch((error) => report("sweep", error))
    .finally(() => {
      state.running = null
    })
  return state.running
}
