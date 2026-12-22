import { expect, test } from "vitest"
import { isDefaultBranch } from "./default-branch.ts"
import { holdsAnother, keptReason } from "./worktree-deletion.ts"

const agreed = {
  path: "/w",
  branch: "feat",
  loss: { uncommittedFiles: 2, commits: 1 },
  version: "1",
}
const now = { ...agreed, use: null, holdsWorktree: false, holdsSubmodules: false }

test("a worktree goes when it loses what the user agreed to, or less", () => {
  expect(keptReason(agreed, now)).toBeNull()
  const nothing = { uncommittedFiles: 0, commits: 0 }
  expect(keptReason(agreed, { ...now, loss: nothing, version: "2" })).toBeNull()
})

test("a worktree stays when it would lose more, changed branch, is in use or holds another", () => {
  const more = { _tag: "losesMore" }
  expect(keptReason(agreed, { ...now, loss: { uncommittedFiles: 3, commits: 0 } })).toEqual(more)
  expect(keptReason(agreed, { ...now, loss: { uncommittedFiles: 0, commits: 2 } })).toEqual(more)
  expect(keptReason(agreed, { ...now, version: "2" })).toEqual({ _tag: "changed" })
  expect(keptReason(agreed, { ...now, holdsSubmodules: true })).toEqual({
    _tag: "holdsSubmodules",
  })
  expect(keptReason(agreed, { ...now, branch: null })).toEqual({ _tag: "branchChanged" })
  expect(keptReason(agreed, { ...now, use: "tab" })).toEqual({ _tag: "inUse", use: "tab" })
  expect(keptReason(agreed, { ...now, holdsWorktree: true })).toEqual({ _tag: "holdsWorktree" })
})

test("a working folder on several branches stays when one of its repositories changed branch", () => {
  const on = (web: string) => ({
    branch: null,
    repositories: [
      { name: "api", branch: "feat-a" },
      { name: "web", branch: web },
    ],
  })
  expect(keptReason({ ...agreed, ...on("feat-b") }, { ...now, ...on("feat-b") })).toBeNull()
  expect(keptReason({ ...agreed, ...on("feat-b") }, { ...now, ...on("feat-c") })).toEqual({
    _tag: "branchChanged",
  })
})

test("only a worktree inside the folder is held, not one whose name starts the same", () => {
  expect(holdsAnother("/w/a", ["/w/a", "/w/a/.worktrees/b"])).toBe(true)
  expect(holdsAnother("/w/a", ["/w/a", "/w/ab"])).toBe(false)
})

test("the default branch is the one origin names, or main and master when it names none", () => {
  expect(isDefaultBranch("develop", "origin/develop")).toBe(true)
  expect(isDefaultBranch("main", "origin/develop")).toBe(false)
  expect(isDefaultBranch("main", null)).toBe(true)
  expect(isDefaultBranch("feat", null)).toBe(false)
})
