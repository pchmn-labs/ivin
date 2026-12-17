import { execFileSync } from "node:child_process"
import { join } from "node:path"
import { sendMessage } from "../../../e2e/session-helpers.ts"
import { type Scenario, type Shot, openProject, newSession } from "../app.ts"
import { gitEnv } from "../repo.ts"

const run = async (shot: Shot) => {
  const { window, repo, shoot } = shot
  await openProject(shot)
  await window.getByTestId("working-folder-picker").click()
  await window.getByRole("option", { name: /docs\/adr/ }).click()
  await sendMessage(window, "Document the order totals")
  await window
    .getByTestId("transcript")
    .getByText(/^The scripted answer/)
    .waitFor()
  await sendMessage(window, "Fix the empty order page")
  await window
    .getByTestId("transcript")
    .getByText(/^Worked for .* tool calls/)
    .waitFor()
  // The window opens in the background, unfocused, so a turn that ends leaves its check.
  await window.locator("[data-done]").first().waitFor()
  await shoot("unseen-session")
  await sendMessage(window, "Add tests for the order totals")
  await window.getByTestId("question-sheet").waitFor()
  execFileSync("git", ["worktree", "remove", "--force", join(repo, ".worktrees", "docs-adr")], {
    cwd: repo,
    env: gitEnv,
  })
  await newSession(window)
  await window.getByTestId("tab").filter({ hasText: "Document the order totals" }).click()
  await window.getByTestId("session-location").getByText("Worktree deleted").waitFor()
  await window.getByTestId("question-sheet").waitFor()
  await shoot("worktree-deleted-while-waiting")
  await window.keyboard.press("1")
  await window.getByText("Choose one or more").waitFor()
  await window.keyboard.press("Space")
  await window.keyboard.press("Enter")
  await window.getByText("Where should the agent continue?").waitFor()
  await shoot("worktree-deleted-picker")
  await window
    .getByTestId("pick-working-folder")
    .getByText("Current checkout", { exact: true })
    .click()
  await window.getByRole("button", { name: "Continue here" }).click()
  await window.getByRole("textbox", { name: "Message" }).waitFor()
}

export const worktree: Scenario = { name: "worktree", run }
