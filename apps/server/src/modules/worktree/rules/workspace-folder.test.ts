import { expect, test } from "vitest"
import {
  checkoutStart,
  freeWorkspaceBranch,
  subfolderNames,
  isUneditedAgentsFile,
  workingFolderAgentsFile,
  workingFolderPath,
  workingFoldersOf,
} from "./workspace-folder.ts"

test("a session on the checkouts starts in the first folder, even when the folders share a parent", () => {
  expect(checkoutStart(["/w/api", "/w/web"])).toEqual({
    cwd: "/w/api",
    extraDirectories: ["/w/web"],
  })
  expect(checkoutStart(["/w/api"])).toEqual({ cwd: "/w/api", extraDirectories: [] })
  expect(checkoutStart([])).toBeNull()
})

test("folders with the same name get -2, -3", () => {
  expect(subfolderNames(["/a/app", "/b/app", "/c/app", "/d/lib"])).toEqual([
    "app",
    "app-2",
    "app-3",
    "lib",
  ])
})

test("the branch is the first free one", () => {
  expect(freeWorkspaceBranch("12345678-aaaa", () => false)).toBe("ivin/12345678")
  expect(freeWorkspaceBranch("12345678-aaaa", (b) => b === "ivin/12345678")).toBe("ivin/12345678-2")
})

test("the working folder is named after the workspace and the branch", () => {
  expect(workingFolderPath("/h/.ivin/worktrees/", "ws", "ivin/12345678")).toBe(
    "/h/.ivin/worktrees/ws/ivin-12345678",
  )
})

test("a workspace's worktrees group into the working folders that hold them, with their shared branch", () => {
  const folders = workingFoldersOf("/w/ivin", [
    { repository: "/r/api", path: "/w/ivin/ivin-b/api", branch: "feat/b" },
    { repository: "/r/api", path: "/w/ivin/ivin-a/api", branch: "ivin/a" },
    { repository: "/r/web", path: "/w/ivin/ivin-a/web", branch: "ivin/a" },
    { repository: "/r/web", path: "/w/ivin/ivin-b/web", branch: "main" },
    { repository: "/r/web", path: "/elsewhere/web", branch: "x" },
    { repository: "/r/web", path: "/w/ivin-other/x/web", branch: "x" },
  ])

  expect(folders.map((f) => [f.path, f.branch, f.worktrees.length])).toEqual([
    ["/w/ivin/ivin-a", "ivin/a", 2],
    ["/w/ivin/ivin-b", null, 2],
  ])
})

test("the AGENTS.md names the branch and lists each subfolder with its project folder, in order", () => {
  const lines = workingFolderAgentsFile("ivin/12345678", [
    { name: "app", repository: "/a/app" },
    { name: "app-2", repository: "/b/app" },
  ]).split("\n")
  expect(lines.join("\n")).toContain("`ivin/12345678`")
  expect(lines.filter((line) => line.startsWith("- "))).toEqual([
    "- `app`: worktree of `/a/app`",
    "- `app-2`: worktree of `/b/app`",
  ])
})

test("an AGENTS.md is unedited whatever the order of its subfolders and the branch's new name, and never when the branches differ", () => {
  const app = { repository: "/a/app", path: "/w/ws/ivin-a/app", branch: "ivin/a" }
  const other = { repository: "/b/app", path: "/w/ws/ivin-a/app-2", branch: "ivin/a" }
  const folder = { path: "/w/ws/ivin-a", branch: "ivin/a", worktrees: [app, other] }
  const text = workingFolderAgentsFile("ivin/a", [
    { name: "app-2", repository: "/b/app" },
    { name: "app", repository: "/a/app" },
  ])

  expect(isUneditedAgentsFile(text, folder)).toBe(true)
  expect(isUneditedAgentsFile(text, { ...folder, branch: "feat/renamed" })).toBe(true)
  expect(isUneditedAgentsFile(`${text}more\n`, folder)).toBe(false)
  expect(isUneditedAgentsFile(text, { ...folder, worktrees: [app] })).toBe(false)
  expect(isUneditedAgentsFile(text, { ...folder, branch: null })).toBe(false)
})
