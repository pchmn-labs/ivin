import type { Session } from "@ivin/plugin-api/server"
import { bareBranch, hasBranchPr, pickBranchPr } from "../rules/branch-pr.ts"
import { isRecord } from "../rules/is-record.ts"
import { gh, repoOf } from "./gh.ts"
import type { GithubState } from "./state.ts"
import { adoptPr } from "./adopt-pr.ts"

// Looks once per branch, across restarts, for the pull request opened from the session's branch.
export const lookUpBranchPr = async (github: GithubState, session: Session) => {
  const { seenBranch, lookingUp } = github
  if (seenBranch.has(session.id) && seenBranch.get(session.id) === session.branch) return
  if (lookingUp.has(session.id)) return
  lookingUp.add(session.id)
  try {
    const key = `branch:${session.id}`
    const stored = await github.ctx.storage.get(key)
    // A lookup stored before `branches` read no base or head branch, so it runs once more.
    if (isRecord(stored) && stored.branch === session.branch && stored.branches === true) {
      seenBranch.set(session.id, session.branch)
      return
    }
    if (session.branch !== null) {
      const repo = await repoOf(github, session)
      if (repo !== null && hasBranchPr(session.branch, repo)) {
        const list = await gh(
          github,
          [
            "pr",
            "list",
            "--head",
            bareBranch(session.branch),
            "--state",
            "all",
            "--json",
            "url,headRepositoryOwner,state,isDraft,title,updatedAt,baseRefName,headRefName",
            "--limit",
            "20",
          ],
          session,
        )
        const pr = pickBranchPr(list, repo.owner)
        if (pr !== null) {
          const { url, ...initial } = pr
          await adoptPr(github, session, url, "branch", initial)
        }
      }
    }
    await github.ctx.storage.set(key, { branch: session.branch, branches: true })
    seenBranch.set(session.id, session.branch)
  } finally {
    lookingUp.delete(session.id)
  }
}
