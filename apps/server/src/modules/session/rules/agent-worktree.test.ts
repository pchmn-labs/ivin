import type { ToolActivity } from "@ivin/harness"
import { describe, expect, test } from "vitest"
import {
  folderAfterRemoval,
  folderAfterTool,
  folderMovedTo,
  needsWorktreeList,
  canMoveFolder,
} from "./agent-worktree.ts"

const checkout = "/repo"
const switched = `${checkout}/.claude/worktrees/try-adopt`
const added = `${checkout}/.worktrees/try-adopt`
const shell = (command: string): ToolActivity => ({ type: "shell", command })

const after = (activity: ToolActivity, adoptable: readonly string[] = [added]) =>
  folderAfterTool({
    activity,
    workingFolder: checkout,
    folders: [checkout, switched, added],
    adoptable,
  })

test("an agent switching to a folder git lists moves there", () => {
  expect(after({ type: "folder_switch", path: switched })).toBe(switched)
})

test("an agent switching back to the checkout moves there", () => {
  expect(
    folderAfterTool({
      activity: { type: "folder_switch", path: checkout },
      workingFolder: switched,
      folders: [checkout, switched],
      adoptable: [],
    }),
  ).toBe(checkout)
})

test("a switch to a folder git does not list moves nothing", () => {
  expect(after({ type: "folder_switch", path: "/elsewhere" })).toBeNull()
})

test("creating a worktree with git worktree add does not move the agent into it", () => {
  expect(after(shell("git worktree add .worktrees/try-adopt -b try/adopt"))).toBeNull()
})

test.each([
  ["a relative cd", "cd .worktrees/try-adopt && git branch --show-current"],
  [
    "a cd chained to its creation",
    "git worktree add .worktrees/try-adopt -b try/adopt && cd .worktrees/try-adopt",
  ],
  ["an absolute path", `pnpm --dir ${added}/packages/ui test`],
  ["a ./ path", "cd ./.worktrees/try-adopt"],
])("a command that runs in a worktree the agent created moves it there: %s", (_, command) => {
  expect(after(shell(command))).toBe(added)
})

test("another tool naming a file in a worktree the agent created moves it there", () => {
  expect(after({ type: "other", text: JSON.stringify({ file_path: `${added}/README.md` }) })).toBe(
    added,
  )
})

test("a command naming a worktree the agent did not create moves nothing", () => {
  expect(after(shell("cd .worktrees/try-adopt && git log"), [])).toBeNull()
})

test("a path that only starts like the worktree's is not a mention of it", () => {
  expect(after(shell("cd .worktrees/try-adopt-2 && ls"))).toBeNull()
})

test("git's worktree list is read after a shell command or a folder switch only", () => {
  expect(needsWorktreeList(shell("ls"))).toBe(true)
  expect(needsWorktreeList({ type: "folder_switch", path: switched })).toBe(true)
  expect(needsWorktreeList({ type: "other", text: "{}" })).toBe(false)
})

test("a tool call that is no shell command or folder switch reads no store and no worktree list until the run made a worktree", () => {
  const read: ToolActivity = { type: "other", text: "{}" }
  expect(canMoveFolder(read, { created: 0, adopted: 0 })).toBe(false)
  expect(canMoveFolder(read, { created: 1, adopted: 0 })).toBe(true)
  expect(canMoveFolder(read, { created: 0, adopted: 1 })).toBe(true)
  expect(canMoveFolder(shell("ls"), { created: 0, adopted: 0 })).toBe(true)
})

describe("folderMovedTo", () => {
  const moved = (workingFolder: string, listed: string[], appeared: string[]) =>
    folderMovedTo({ workingFolder, projectPath: "/p", listed: new Set(listed), appeared })

  test("follows the working folder to the one worktree that appeared as it left the list", () => {
    expect(moved("/p/.worktrees/a", ["/p/.worktrees/b"], ["/p/.worktrees/b"])).toBe(
      "/p/.worktrees/b",
    )
  })

  test("moves nothing when several worktrees appeared, since it cannot tell which", () => {
    expect(
      moved(
        "/p/.worktrees/a",
        ["/p/.worktrees/b", "/p/.worktrees/c"],
        ["/p/.worktrees/b", "/p/.worktrees/c"],
      ),
    ).toBeNull()
  })

  test("moves nothing while the working folder is still listed, or is the checkout", () => {
    expect(
      moved("/p/.worktrees/a", ["/p/.worktrees/a", "/p/.worktrees/b"], ["/p/.worktrees/b"]),
    ).toBeNull()
    expect(moved("/p", ["/p/.worktrees/b"], ["/p/.worktrees/b"])).toBeNull()
  })
})

describe("folderAfterRemoval", () => {
  const back = (workingFolder: string, listed: string[], returnTo: [string, string][]) =>
    folderAfterRemoval({
      workingFolder,
      projectPath: "/p",
      listed: new Set(listed),
      returnTo: new Map(returnTo),
    })

  test("returns to the folder left for a worktree adopted during the run once it is removed", () => {
    expect(back("/p/.worktrees/a", [], [["/p/.worktrees/a", "/p"]])).toBe("/p")
    expect(
      back("/p/.worktrees/b", ["/p/.worktrees/a"], [["/p/.worktrees/b", "/p/.worktrees/a"]]),
    ).toBe("/p/.worktrees/a")
  })

  test("stays while the adopted worktree is still listed", () => {
    expect(back("/p/.worktrees/a", ["/p/.worktrees/a"], [["/p/.worktrees/a", "/p"]])).toBeNull()
  })

  test("stays in a removed worktree the run did not adopt", () => {
    expect(back("/p/.worktrees/a", [], [])).toBeNull()
  })

  test("stays in the checkout, which git never lists as a worktree", () => {
    expect(back("/p", [], [["/p", "/p/.worktrees/a"]])).toBeNull()
  })

  test("stays when the folder left for the adopted worktree is gone too", () => {
    expect(back("/p/.worktrees/b", [], [["/p/.worktrees/b", "/p/.worktrees/a"]])).toBeNull()
  })
})
