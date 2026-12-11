import type { Session } from "@ivin/plugin-api/server"
import { bareBranch, hasBranchPr, pickBranchPr } from "../rules/branch-pr.ts"
import { isRecord } from "../rules/is-record.ts"
import { gh, repoOf } from "./gh.ts"
import type { GithubState } from "./state.ts"
import { adoptPr } from "./adopt-pr.ts"
import { writePr } from "./pr-annotations.ts"
import { prUrlOf, sessionTarget } from "../rules/session-annotations.ts"

const holdsPr = async ({ ctx }: GithubState, sessionId: string, url: string) =>
  (await ctx.annotations.list(sessionTarget(sessionId), "pr")).some(
    (annotation) => prUrlOf(annotation) === url,
  )

// Looks once per branch, across restarts, for the pull request opened from the session's branch.
export const lookUpBranchPr = async (github: GithubState, session: Session) => {
  const { seenBranch, lookingUp } = github
  if (seenBranch.has(session.id) && seenBranch.get(session.id) === session.branch) return
  if (lookingUp.has(session.id)) return
  lookingUp.add(session.id)
  try {
    const key = `branch:${session.id}`
    const stored = await github.ctx.storage.get(key)
    const looked = isRecord(stored) && stored.branch === session.branch
    if (looked && stored.branches === true) {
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
            "url,headRepositoryOwner,state,isDraft,title,updatedAt,baseRefName,headRefName,isCrossRepository",
            "--limit",
            "20",
          ],
          session,
        )
        const pr = pickBranchPr(list, repo.owner)
        if (pr !== null) {
          const { url, ...initial } = pr
          // A lookup stored before `branches` runs once more, only to add them to a PR still there.
          if (!looked) await adoptPr(github, session, url, "branch", initial)
          else if (await holdsPr(github, session.id, url))
            await writePr(github, session.id, url, (existing) => ({
              ...existing!,
              ...(existing?.base === undefined &&
                initial.base !== undefined && { base: initial.base }),
              ...(existing?.head === undefined &&
                initial.head !== undefined && { head: initial.head }),
            }))
        }
      }
    }
    await github.ctx.storage.set(key, { branch: session.branch, branches: true })
    seenBranch.set(session.id, session.branch)
  } finally {
    lookingUp.delete(session.id)
  }
}
