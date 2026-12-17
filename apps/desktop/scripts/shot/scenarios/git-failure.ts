import { appendFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { type Scenario, type Shot, openProject } from "../app.ts"

const run = async (shot: Shot) => {
  const { window, repo, sidebar, shoot } = shot
  await openProject(shot)
  appendFileSync(join(repo, ".git/config"), "[broken\n")
  // The status is read again after a change on disk.
  writeFileSync(join(repo, "notes.txt"), "a change")
  await sidebar.getByRole("tab", { name: "Files" }).click()
  await sidebar.getByRole("button", { name: "Retry" }).first().waitFor()
  await shoot("files-git-failure")
  await window.getByTestId("branch-picker").click()
  await window.getByTestId("branch-picker-git-message").waitFor()
  await shoot("branch-picker-git-failure")
  await window.keyboard.press("Escape")
}

export const gitFailure: Scenario = { name: "git-failure", run }
