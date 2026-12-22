import type { UnreadWorktree, WorktreeLoss, WorktreeState } from "@ivin/contracts/worktree"
import { linkNumber } from "./link-look.ts"

export type ListedWorktree = WorktreeState | UnreadWorktree
export type WorktreeGroup = "canGo" | "decide" | "inUse"

export const isRead = (worktree: ListedWorktree): worktree is WorktreeState =>
  !("unread" in worktree)

export const groupOf = (worktree: ListedWorktree): WorktreeGroup => {
  if (!isRead(worktree)) return "decide"
  if (worktree.use !== null) return "inUse"
  return worktree.canGo ? "canGo" : "decide"
}

export const canBeChecked = (worktree: ListedWorktree): worktree is WorktreeState =>
  isRead(worktree) && worktree.use === null && !worktree.holdsSubmodules

export const plural = (count: number, one: string) => `${count} ${one}${count === 1 ? "" : "s"}`

export const nameOf = (worktree: ListedWorktree) => {
  if (worktree.branch !== null) return worktree.branch
  const folder = worktree.path.slice(worktree.path.lastIndexOf("/") + 1)
  return isRead(worktree) && worktree.detached ? `${folder} (detached)` : folder
}

export const folderIn = (projectPath: string, path: string) =>
  path.startsWith(`${projectPath}/`) ? path.slice(projectPath.length + 1) : path

export const lossParts = ({ uncommittedFiles, commits }: WorktreeLoss): ReadonlyArray<string> => [
  ...(uncommittedFiles > 0 ? [plural(uncommittedFiles, "uncommitted file")] : []),
  ...(commits > 0 ? [`${plural(commits, "commit")} on no other branch`] : []),
]

export const totalLoss = (worktrees: ReadonlyArray<WorktreeState>): WorktreeLoss => ({
  uncommittedFiles: worktrees.reduce((sum, w) => sum + w.loss.uncommittedFiles, 0),
  commits: worktrees.reduce((sum, w) => sum + w.loss.commits, 0),
})

export const baseName = (base: string) => base.replace(/^origin\//, "")

const USE = { agent: "Agent running", tab: "Tab open", terminal: "Terminal open" } as const

// Why the worktree is in its group, in one line.
export const reasonOf = (worktree: ListedWorktree): string => {
  if (!isRead(worktree)) return "Git could not read it"
  if (worktree.use !== null) return USE[worktree.use]
  if (worktree.holdsSubmodules) return "Holds submodules"
  const loss = lossParts(worktree.loss)
  if (loss.length > 0) return loss.join(" · ")
  if (worktree.holdsWorktree) return "Holds another worktree"
  if (worktree.detached) return "Detached HEAD"
  const [pull] = worktree.pullRequests
  if (worktree.merged && worktree.hasCommits)
    return pull?.state === "merged"
      ? `${linkNumber(pull.url)} merged`
      : `Merged into ${worktree.base === null ? "its base" : baseName(worktree.base)}`
  if (worktree.merged) return "No commit of its own"
  if (pull?.state === "open" || pull?.state === "draft")
    return `${linkNumber(pull.url)} ${pull.state}`
  if (worktree.commitsNotInBase === null) return "No origin to compare with"
  return `${plural(worktree.commitsNotInBase, "commit")} not in ${worktree.base === null ? "the base branches" : baseName(worktree.base)}`
}
