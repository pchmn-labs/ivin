import { useState } from "react"

export type PullState = "open" | "draft" | "merged" | "closed"

export interface Worktree {
  readonly id: string
  readonly folder: string
  // Null on a detached HEAD.
  readonly branch: string | null
  readonly session: {
    readonly title: string
    readonly tab: boolean
    readonly status: "working" | "idle"
  } | null
  readonly uncommitted: number
  // Commits that are not in main.
  readonly ahead: number
  // Commits that no other branch holds, local or on origin.
  readonly unpushed: number
  readonly pull: {
    readonly number: number
    readonly state: PullState
    readonly title: string
    readonly author: string
    readonly excerpt?: string
    readonly hoursAgo: number
  } | null
  readonly issue: { readonly number: number; readonly open: boolean; readonly title: string } | null
  readonly terminal: boolean
  readonly activity: string
}

export type Verdict = "inUse" | "canGo" | "decide"

export const WORKTREES: readonly Worktree[] = [
  {
    id: "w1",
    folder: "ivin-76012dd8",
    branch: "feat/730-sweep-worktrees-in-background",
    session: { title: "Remove merged worktrees after ivin starts", tab: true, status: "working" },
    uncommitted: 6,
    ahead: 2,
    unpushed: 2,
    pull: null,
    issue: { number: 730, open: true, title: "Remove clean, merged worktrees in the background after ivin starts and at regular intervals" },
    terminal: false,
    activity: "now",
  },
  {
    id: "w2",
    folder: "fix-batch-session-list",
    branch: "fix/batch-session-list",
    session: { title: "Write a project's sessions a chunk at a time", tab: true, status: "idle" },
    uncommitted: 0,
    ahead: 1,
    unpushed: 0,
    pull: { number: 731, state: "open", title: "fix(sessions): write the sessions a project already has to its list a chunk at a time", author: "pchmn", excerpt: "Opening a project with 2,000 sessions froze the sidebar for 4 s: the list is now written 200 rows at a time.", hoursAgo: 0.2 },
    issue: null,
    terminal: false,
    activity: "12 min",
  },
  {
    id: "w3",
    folder: "ivin-4b5c7acd",
    branch: "perf/build-package",
    session: { title: "Minify the Node bundles", tab: false, status: "idle" },
    uncommitted: 0,
    ahead: 2,
    unpushed: 0,
    pull: { number: 726, state: "merged", title: "perf(build): minify the Node bundles and cache their compilation across launches", author: "pchmn", hoursAgo: 3 },
    issue: null,
    terminal: false,
    activity: "3 h",
  },
  {
    id: "w4",
    folder: "ivin-bfe12a4a",
    branch: "feat/622-pin-a-message-or-a-part-of-one-in-a-sessions-transcript",
    session: { title: "Pin a message or a part of one", tab: false, status: "idle" },
    uncommitted: 0,
    ahead: 8,
    unpushed: 0,
    pull: { number: 626, state: "merged", title: "feat(transcript): pin a message or a part of one in a session's transcript", author: "pchmn", excerpt: "A pinned part stays in a strip above the transcript; Unpin from its menu or the strip.", hoursAgo: 190 },
    issue: { number: 622, open: false, title: "Pin a message or a part of one in a session's transcript" },
    terminal: false,
    activity: "8 d",
  },
  {
    id: "w5",
    folder: "ivin-9409f65c",
    branch: "ivin/9409f65c",
    session: { title: "Why does the Changes count lag?", tab: false, status: "idle" },
    uncommitted: 0,
    ahead: 0,
    unpushed: 0,
    pull: null,
    issue: null,
    terminal: false,
    activity: "16 d",
  },
  {
    id: "w6",
    folder: "ivin-e515f69b",
    branch: "ivin/e515f69b",
    session: { title: "Explain the composer's draft store", tab: false, status: "idle" },
    uncommitted: 0,
    ahead: 0,
    unpushed: 0,
    pull: null,
    issue: null,
    terminal: false,
    activity: "6 d",
  },
  {
    id: "w7",
    folder: "ci-e2e-macos-on-avrea-by-label",
    branch: "ci/e2e-macos-on-avrea-by-label",
    session: null,
    uncommitted: 0,
    ahead: 2,
    unpushed: 0,
    pull: { number: 22, state: "open", title: "ci: run the macOS end-to-end tests on Avrea, on main and on PRs labelled e2e:macos", author: "pchmn", excerpt: "Waiting on Avrea's runner quota before it can run on every PR.", hoursAgo: 640 },
    issue: null,
    terminal: false,
    activity: "4 w",
  },
  {
    id: "w8",
    folder: "feat-113-add-the-ivin-command",
    branch: "feat/113-add-the-ivin-command",
    session: null,
    uncommitted: 42,
    ahead: 0,
    unpushed: 0,
    pull: null,
    issue: { number: 113, open: false, title: "Add the ivin command for agents and the user" },
    terminal: false,
    activity: "4 w",
  },
  {
    id: "w9",
    folder: "ivin-1be76867",
    branch: "ivin/1be76867",
    session: { title: "Keep the transcript in place while it loads", tab: false, status: "idle" },
    uncommitted: 13,
    ahead: 0,
    unpushed: 0,
    pull: null,
    issue: null,
    terminal: false,
    activity: "11 d",
  },
  {
    id: "w10",
    folder: "spike-146-headless-tree",
    branch: "spike/146-headless-tree",
    session: null,
    uncommitted: 0,
    ahead: 1,
    unpushed: 1,
    pull: null,
    issue: { number: 146, open: false, title: "Pick a tree library for the Files tab" },
    terminal: false,
    activity: "3 w",
  },
  {
    id: "w11",
    folder: "prototype-411-settings-groups",
    branch: "prototype/411-settings-groups",
    session: null,
    uncommitted: 0,
    ahead: 2,
    unpushed: 2,
    pull: null,
    issue: { number: 411, open: false, title: "Group the settings page into App and Plugins" },
    terminal: true,
    activity: "2 w",
  },
  {
    id: "w12",
    folder: "build-main",
    branch: null,
    session: null,
    uncommitted: 0,
    ahead: 0,
    unpushed: 0,
    pull: null,
    issue: null,
    terminal: false,
    activity: "4 w",
  },
  {
    id: "w13",
    folder: "docs-plugin-package-json-dependencies-permissions",
    branch: "docs/plugin-package-json-dependencies-permissions",
    session: null,
    uncommitted: 4,
    ahead: 0,
    unpushed: 0,
    pull: null,
    issue: null,
    terminal: false,
    activity: "4 w",
  },
]

export const inUse = (w: Worktree) =>
  w.terminal || (w.session !== null && (w.session.tab || w.session.status === "working"))

// The rule the automatic cleanup follows (#730): clean, and merged or never committed to by its session.
export const verdictOf = (w: Worktree): Verdict => {
  if (inUse(w)) return "inUse"
  const clean = w.uncommitted === 0
  const merged = w.pull?.state === "merged"
  const empty = w.ahead === 0 && w.session !== null && w.branch !== null
  return clean && (merged || empty) ? "canGo" : "decide"
}

export const plural = (n: number, one: string, many = `${one}s`) =>
  `${n} ${n === 1 ? one : many}`

// What deleting the worktree throws away for good.
export const lossOf = (w: Worktree): string[] => [
  ...(w.uncommitted > 0 ? [plural(w.uncommitted, "uncommitted file")] : []),
  ...(w.unpushed > 0 ? [plural(w.unpushed, "commit") + " on no other branch"] : []),
]

// Why a worktree is in use, or why it waits on the user.
export const reasonOf = (w: Worktree): string => {
  if (w.session?.status === "working") return "Agent working"
  if (w.session?.tab) return "Tab open"
  if (w.terminal) return "Terminal open"
  if (w.branch === null) return "Detached HEAD"
  const loss = lossOf(w)
  if (loss.length > 0) return loss.join(" · ")
  if (w.pull?.state === "open") return `#${w.pull.number} open`
  if (w.pull?.state === "merged") return `#${w.pull.number} merged`
  if (w.ahead === 0) return "No commit"
  return plural(w.ahead, "commit") + " not in main"
}

export function useWorktrees() {
  const [list, setList] = useState(WORKTREES)
  return {
    list,
    remove: (ids: readonly string[]) => setList((all) => all.filter((w) => !ids.includes(w.id))),
    reset: () => setList(WORKTREES),
  }
}
