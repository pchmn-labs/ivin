import { readPrData } from "../rules/annotation-data.ts"
import { prUrlOf, sessionTarget } from "../rules/session-annotations.ts"
import { isFinished } from "../rules/pr-status.ts"
import { lookUpBranchPr } from "./look-up-branch-pr.ts"
import { openIssueUrls, refreshIssues } from "./refresh-issues.ts"
import { resolveCitations } from "./resolve-citations.ts"
import { report, type GithubState } from "./state.ts"
import { watchPr } from "./watch-prs.ts"

const ISSUE_EVERY = 10 * 60_000

const sweep = async (github: GithubState) => {
  const { ctx } = github
  for (const session of await ctx.sessions.list()) {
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
  await refreshIssues(github, await openIssueUrls(github, await ctx.sessions.list()), ISSUE_EVERY)
}

// A sweep asked for while one runs runs once more after it.
export const sweepOnce = (github: GithubState): Promise<void> => {
  const state = github.sweep
  if (state.running !== null) {
    state.again = true
    return state.running
  }
  state.running = (async () => {
    do {
      state.again = false
      await sweep(github)
    } while (state.again)
  })()
    .catch((error) => report("sweep", error))
    .finally(() => {
      state.running = null
    })
  return state.running
}
