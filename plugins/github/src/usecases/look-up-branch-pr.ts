import type { Session } from "@ivin/plugin-api/server"
import { bareBranch, branchPrs, hasBranchPr, type BranchPr } from "../rules/branch-pr.ts"
import { isRecord } from "../rules/is-record.ts"
import { gh, repoOf } from "./gh.ts"
import type { GithubState } from "./state.ts"
import { adoptPr } from "./adopt-pr.ts"
import { writePr } from "./pr-annotations.ts"
import { readPrData } from "../rules/annotation-data.ts"
import { branchesOf } from "../rules/pr-status.ts"
import { sessionTarget } from "../rules/session-annotations.ts"

const BRANCH_FIELDS = "baseRefName,headRefName,isCrossRepository"

// Each PR of the branch the session holds, or that it found or created there, gains its branches;
// one past the listed ones is read on its own.
const fillHeldPrs = async (github: GithubState, session: Session, listed: BranchPr[]) => {
  for (const annotation of await github.ctx.annotations.list(sessionTarget(session.id), "pr")) {
    const held = readPrData(annotation.data)
    if (held === null) continue
    const found = listed.find((pr) => pr.url === held.url)
    if (found === undefined && held.relation !== "branch" && held.relation !== "created") continue
    let branches: Pick<BranchPr, "base" | "head"> = found ?? {}
    if (found === undefined && held.base === undefined) {
      const view: unknown = JSON.parse(
        await gh(github, ["pr", "view", held.url, "--json", BRANCH_FIELDS], session),
      )
      if (isRecord(view)) branches = branchesOf(view)
    }
    await writePr(github, session.id, held.url, (existing) => ({
      ...existing!,
      ...(existing?.base === undefined && branches.base !== undefined && { base: branches.base }),
      ...(existing?.head === undefined && branches.head !== undefined && { head: branches.head }),
      fromBranch: true,
    }))
  }
}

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
        const prs = branchPrs(list, repo.owner)
        // A lookup stored before `branches` runs once more, only to fill the PRs still there.
        if (looked) await fillHeldPrs(github, session, prs)
        else if (prs[0] !== undefined) {
          const { url, ...initial } = prs[0]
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
