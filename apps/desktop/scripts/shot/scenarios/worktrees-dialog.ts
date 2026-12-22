import { writeFileSync } from "node:fs"
import { join } from "node:path"
import { sendMessage } from "../../../e2e/session-helpers.ts"
import { type Scenario, type Shot, newSession, openProject } from "../app.ts"
import { git } from "../repo.ts"

const commit = (path: string, file: string) => {
  writeFileSync(join(path, file), file)
  git(path, "add", file)
  git(path, "commit", "--quiet", "-m", file)
}

const run = async (shot: Shot) => {
  const { window, repo, shoot } = shot
  const add = (branch: string, path = join(repo, ".worktrees", branch.replaceAll("/", "-"))) => {
    git(repo, "worktree", "add", "--quiet", "-b", branch, path, "origin/main")
    return path
  }
  for (const [branch, file] of [
    ["feat/order-export", "export.ts"],
    ["fix/empty-order-list-crashes-when-the-first-page-has-no-order", "list.ts"],
  ] as const) {
    commit(add(branch), file)
    git(repo, "merge", "--quiet", "--no-ff", "-m", `merge ${branch}`, branch)
    git(repo, "push", "--quiet", "origin", "main")
  }
  git(repo, "worktree", "lock", join(repo, ".worktrees", "feat-order-export"))
  const draft = add("feat/draft-invoices")
  for (const name of ["a", "b", "c"]) writeFileSync(join(draft, `${name}.txt`), name)
  commit(add("spike/order-search"), "search.ts")
  git(repo, "worktree", "add", "--quiet", "--detach", join(repo, ".worktrees", "build-main"))

  await openProject(shot)
  await window.getByTestId("working-folder-picker").click()
  await window.getByRole("option", { name: /docs\/adr/ }).click()
  await sendMessage(window, "How many files are there?")
  await window
    .getByTestId("transcript")
    .getByText(/^The scripted answer/)
    .waitFor()
  await newSession(window)
  await window.getByRole("button", { name: "Project actions" }).click()
  await window.getByRole("menuitem", { name: "Worktrees" }).click()
  const dialog = window.getByRole("dialog", { name: "Worktrees" })
  await dialog.getByText("Updated just now").waitFor()
  await dialog.getByRole("checkbox", { name: /^feat\/draft/ }).click()
  await dialog.getByRole("checkbox", { name: /^spike/ }).click()
  await shoot("open")
  await dialog.getByRole("checkbox", { name: /^docs\/adr/ }).hover()
  await shoot("in-use")

  writeFileSync(join(draft, "late.txt"), "late")
  await dialog.getByRole("button", { name: "Delete 4 worktrees" }).click()
  await dialog.getByRole("group", { name: "Not deleted" }).waitFor()
  await dialog.getByRole("button", { name: "Delete 2 worktrees" }).waitFor()
  await shoot("kept")
  await window.setViewportSize({ width: 640, height: 560 })
  await shoot("narrow")
}

export const worktreesDialog: Scenario = { name: "worktrees-dialog", run }
