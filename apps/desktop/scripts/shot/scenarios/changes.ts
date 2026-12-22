import { execFileSync } from "node:child_process"
import { mkdirSync, rmSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { type Scenario, type Shot, openProject } from "../app.ts"
import { gitEnv } from "../repo.ts"

const run = async (shot: Shot) => {
  const { window, repo, sidebar, shoot } = shot
  await openProject(shot)
  await window.getByRole("tab", { name: /^Changes/ }).click()
  await window.getByText(/^No changes since/).waitFor()
  await shoot("no-changes")
  const changedFiles = Array.from({ length: 14 }, (_, i) => join(repo, `change-${i}.txt`))
  for (const file of changedFiles) writeFileSync(file, "changed\n")
  await window.getByRole("tab", { name: /^Changes\s*14$/ }).waitFor()
  await shoot("changes-count")
  for (const file of changedFiles) rmSync(file)
  await window.getByRole("tab", { name: /^Changes$/ }).waitFor()
  // A commit ahead of origin and uncommitted edits, for the Changes tab's two lists.
  const git = (...args: string[]) => execFileSync("git", args, { cwd: repo, env: gitEnv })
  git("remote", "set-head", "origin", "main")
  writeFileSync(join(repo, "src/orders/empty-page.ts"), "export const EMPTY_PAGE = []\n")
  git("add", "src/orders/empty-page.ts")
  git("commit", "--quiet", "-m", "empty page")
  writeFileSync(join(repo, "README.md"), "hello\n\nOrders, with totals in cents.\n")
  writeFileSync(join(repo, "src/main.ts"), 'import { total } from "./orders/total.ts"\n')
  writeFileSync(join(repo, "NOTES.md"), "- empty page\n")
  // Long enough for its name and its folder to be cut.
  const longChange =
    "src/orders/pricing/discounts/seasonal/order-total-with-discounts-and-shipping-rules.ts"
  mkdirSync(join(repo, dirname(longChange)), { recursive: true })
  writeFileSync(join(repo, longChange), "")
  await sidebar.getByRole("tab", { name: /^Changes/ }).click()
  await sidebar
    .getByRole("list", { name: "Committed changes" })
    .getByText("empty-page.ts")
    .waitFor()
  await sidebar.getByRole("list", { name: "Uncommitted changes" }).getByText("NOTES.md").waitFor()
  await shoot("changes-tab")
  rmSync(join(repo, "src/orders/pricing"), { recursive: true })
  await sidebar.getByRole("list", { name: "Uncommitted changes" }).getByText("README.md").hover()
  await window.getByRole("button", { name: "Discard the changes to README.md" }).hover()
  await window.getByText("Discard changes…").waitFor()
  await shoot("discard-tooltip")
  await window.getByRole("button", { name: "Discard the changes to README.md" }).click()
  await window.getByRole("dialog").waitFor()
  await shoot("discard-dialog")
  await window.keyboard.press("Escape")
  await window.getByRole("dialog").waitFor({ state: "detached" })
  await sidebar.getByRole("list", { name: "Uncommitted changes" }).getByText("README.md").click()
  const diffView = window.locator(".iv-diff-view")
  const addedLines = diffView.locator(".cm-line.iv-diff-line--added")
  const from = (await addedLines.first().boundingBox())!
  const to = (await addedLines.last().boundingBox())!
  await window.mouse.move(from.x + 4, from.y + from.height / 2)
  await window.mouse.down()
  await window.mouse.move(to.x + 120, to.y + to.height / 2, { steps: 5 })
  await window.mouse.up()
  await shoot("diff-tab")
  await sidebar.getByRole("button", { name: "View all changes" }).click()
  const allChanges = window.locator(".iv-all-changes")
  await allChanges.locator(".iv-all-changes__file").nth(1).waitFor()
  await shoot("all-changes")
  await window.evaluate(() => document.documentElement.setAttribute("data-theme", "forest-dark"))
  await shoot("all-changes-dark")
  await window.evaluate(() => document.documentElement.removeAttribute("data-theme"))
  const firstLine = allChanges.locator(".cm-line").first()
  await firstLine.hover()
  await allChanges.locator(".iv-review-gutter .cm-gutterElement").nth(1).click()
  await allChanges.getByLabel("Comment").fill("Keep the cents.")
  await shoot("all-changes-writing")
  await allChanges.getByRole("button", { name: "Add to review" }).click()
  await allChanges.getByText("1 draft").waitFor()
  await allChanges.locator(".iv-review-draft svg").waitFor()
  await shoot("all-changes-draft")
  await allChanges.getByRole("button", { name: "Discard all" }).click()
  await allChanges.getByText("No drafts").waitFor()
  mkdirSync(join(repo, "scratch"))
  for (let i = 1; i <= 60; i++) writeFileSync(join(repo, "scratch", `generated-file-${i}.txt`), "x")
  await sidebar
    .getByRole("list", { name: "Uncommitted changes" })
    .getByText("generated-file-60.txt")
    .waitFor()
  await sidebar.getByRole("list", { name: "Uncommitted changes" }).getByText("README.md").hover()
  await window.getByRole("button", { name: "Discard all uncommitted changes" }).click()
  await window
    .getByRole("dialog")
    .getByRole("button", { name: /^Discard/ })
    .last()
    .waitFor()
  await shoot("discard-all-dialog")
  await window.keyboard.press("Escape")
  await window.getByRole("dialog").waitFor({ state: "detached" })
}

export const changes: Scenario = { name: "changes", run }
