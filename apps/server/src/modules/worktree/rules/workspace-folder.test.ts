import { expect, test } from "vitest"
import {
  checkoutStart,
  freeWorkspaceBranch,
  subfolderNames,
  workingFolderNotes,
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

test("the notes name the branch and each subfolder with the project folder it is a worktree of", () => {
  expect(
    workingFolderNotes("ivin/12345678", [
      { name: "app", repository: "/a/app" },
      { name: "app-2", repository: "/b/app" },
    ]),
  ).toBe(
    [
      "# Working folder",
      "",
      "This folder is not a git repository. Each subfolder is a git worktree of one project, on the branch `ivin/12345678`, created from the project's default branch:",
      "",
      "- `app`: worktree of `/a/app`",
      "- `app-2`: worktree of `/b/app`",
      "",
    ].join("\n"),
  )
})
