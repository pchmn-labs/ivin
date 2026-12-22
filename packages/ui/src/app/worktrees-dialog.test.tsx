import type { WorktreeState } from "@ivin/contracts/worktree"
import { DateTime } from "effect"
import { afterEach, expect, test } from "vitest"
import { page, userEvent } from "vitest/browser"
import { makeFakeServer } from "../core/fake-server-client.ts"
import { mountApp } from "./test-app.tsx"

afterEach(() => document.getElementById("root")?.remove())

let hour = 0
const worktree = (branch: string, state: Partial<WorktreeState> = {}): WorktreeState => ({
  path: `/dev/ivin/.worktrees/${branch}`,
  branch,
  detached: false,
  use: null,
  canGo: false,
  loss: { uncommittedFiles: 0, commits: 0 },
  version: "1",
  base: "origin/main",
  commitsNotInBase: 1,
  hasCommits: true,
  merged: false,
  holdsWorktree: false,
  holdsSubmodules: false,
  sessions: [],
  // Listed in the order they are made.
  lastActivityAt: DateTime.makeUnsafe(Date.now() - ++hour * 3_600_000),
  pullRequests: [],
  issues: [],
  ...state,
})
const merged = (branch: string) => worktree(branch, { canGo: true, merged: true })

const mount = async (states: ReadonlyArray<WorktreeState>) => {
  const server = makeFakeServer({
    project: { path: "/dev/ivin", name: "ivin", lastOpenedAt: DateTime.makeUnsafe(0) },
  })
  server.states.push(...states)
  await mountApp(server)
  await expect.element(page.getByTestId("project-name")).toHaveTextContent("ivin")
  return server
}

const dialog = page.getByRole("dialog", { name: "Worktrees" })
const box = (name: string) => dialog.getByRole("checkbox", { name: new RegExp(`^${name}`) })
const button = (name: string) => dialog.getByRole("button", { name, exact: true })

const open = async () => {
  await page.getByRole("button", { name: "Project actions" }).click()
  await page.getByRole("menuitem", { name: "Worktrees" }).click()
  await expect.element(dialog).toBeVisible()
}

test("the project menu opens the dialog with what can go checked, and deleting it closes the dialog", async () => {
  const server = await mount([merged("done"), worktree("draft")])
  await open()

  await expect.element(button("Cancel")).toHaveFocus()
  await expect.element(box("done")).toBeChecked()
  await expect.element(box("draft")).not.toBeChecked()
  await button("Delete 1 worktree").click()

  await expect.element(dialog).not.toBeInTheDocument()
  expect(server.deletions.map(({ path }) => path)).toEqual(["/dev/ivin/.worktrees/done"])
})

test("a worktree found merged once origin is fetched is checked at opening, not by a refresh", async () => {
  const server = await mount([worktree("first"), worktree("second"), merged("third")])
  server.onFetchedStates(() => (server.states[0] = { ...server.states[0]!, ...merged("first") }))
  await open()
  await expect.element(box("first")).toBeChecked()

  await box("third").click()
  server.onFetchedStates(() => (server.states[1] = { ...server.states[1]!, ...merged("second") }))
  await button("Refresh").click()

  await expect.element(dialog.getByRole("group", { name: "Can go" })).toMatchTextContent(/second/)
  await expect.element(box("second")).not.toBeChecked()
  await expect.element(box("third")).not.toBeChecked()
  await expect.element(box("first")).toBeChecked()
})

test("a kept worktree stays checked with its reason, and Delete sends what it loses now", async () => {
  const lossy = worktree("lossy", { loss: { uncommittedFiles: 2, commits: 0 } })
  const server = await mount([merged("done"), lossy])
  server.keepOnDelete({
    _tag: "kept",
    path: lossy.path,
    branchesKept: [],
    reason: { _tag: "losesMore" },
    worktree: { ...lossy, loss: { uncommittedFiles: 5, commits: 0 } },
  })
  await open()
  await box("lossy").click()
  await expect.element(dialog.getByText("Loses 2 uncommitted files")).toBeVisible()
  await button("Delete 2 worktrees").click()

  const kept = dialog.getByRole("group", { name: "Not deleted" })
  await expect.element(kept).toMatchTextContent(/Kept: 3 more uncommitted files/)
  await expect.element(box("done")).not.toBeInTheDocument()
  await expect.element(box("lossy")).toBeChecked()
  await expect.element(box("lossy")).toHaveFocus()
  await expect.element(dialog.getByText("Loses 5 uncommitted files")).toBeVisible()

  const fetch = server.holdNextFetch()
  server.states.push(worktree("new"))
  await button("Refresh").click()
  await expect.element(box("new")).toBeVisible()
  await expect.element(box("done")).not.toBeInTheDocument()
  await expect.element(kept).not.toBeInTheDocument()
  await expect.element(box("lossy")).toBeChecked()
  fetch.release()
  await button("Delete 1 worktree").click()

  await expect.element(dialog).not.toBeInTheDocument()
  expect(server.deletions.at(-1)).toEqual({
    path: lossy.path,
    loss: { uncommittedFiles: 5, commits: 0 },
  })
})

test("the arrows reach every row, and Space checks all but those in use", async () => {
  await mount([worktree("draft"), worktree("used", { use: "tab" })])
  await open()
  await expect.element(box("draft")).toBeVisible()
  await expect.element(button("Cancel")).toHaveFocus()

  await userEvent.tab({ shift: true })
  await expect.element(box("draft")).toHaveFocus()
  await userEvent.keyboard(" ")
  await expect.element(box("draft")).toBeChecked()
  await userEvent.keyboard("{ArrowDown}")
  await expect.element(box("used")).toHaveFocus()
  await expect.element(dialog.getByRole("region", { name: "Details" })).toMatchTextContent(/^used/)
  await userEvent.keyboard(" ")
  await expect.element(button("Delete 1 worktree")).toBeVisible()
  await expect.element(box("used")).not.toBeChecked()
})

test("without origin the list stays with a Retry, and a failed listing shows what git reports", async () => {
  const server = await mount([worktree("draft")])
  const fetch = server.holdNextFetch()
  await open()
  await expect.element(dialog.getByText("Fetching origin…")).toBeVisible()
  await expect.element(box("draft")).toBeVisible()
  fetch.fail()
  await expect.element(dialog.getByRole("alert")).toMatchTextContent(/Could not reach origin\./)
  await button("Retry").click()
  await expect.element(dialog.getByText("Updated just now")).toBeVisible()

  server.failListingWith("fatal: bad object HEAD")
  await button("Refresh").click()
  await expect.element(dialog.getByText("fatal: bad object HEAD")).toBeVisible()
  await expect.element(button("Retry")).toBeVisible()
})
