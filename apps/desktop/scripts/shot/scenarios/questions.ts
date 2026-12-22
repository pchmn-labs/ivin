import { sendMessage } from "../../../e2e/session-helpers.ts"
import { settle } from "../../../../../tools/capture/capture.ts"
import { type Scenario, type Shot, openProject, askHowManyFiles } from "../app.ts"

const run = async (shot: Shot) => {
  const { window, shoot } = shot
  await openProject(shot)
  await askHowManyFiles(window)
  await sendMessage(window, "Add tests for the order totals")
  await window.getByTestId("question-sheet").waitFor()
  await shoot("question")
  await window
    .getByRole("main")
    .getByRole("button", { name: "New session", exact: true })
    .first()
    .click()
  await window.getByTestId("working-question").waitFor()
  await shoot("working-panel-question")
  const prTab = window.getByTestId("tab").filter({ hasText: "How many files are there?" })
  await prTab.locator(".iv-status-tile").waitFor()
  // Off the tabs, so none shows its close button.
  await window.mouse.move(0, 400)
  await shoot("tab-pr-badge")
  await prTab.hover()
  await shoot("tab-pr-badge-hover")
  await window.getByTestId("session-card").waitFor()
  await shoot("tab-pr-card")
  await window.getByTestId("session-card").getByText("Closes #7, #8 · Mentions #9").click()
  await shoot("tab-pr-card-issues")
  await window.keyboard.press("Escape")
  await window.mouse.move(600, 500)
  await window.getByTestId("session-card").waitFor({ state: "hidden" })
  await window.mouse.move(0, 400)
  await prTab.click()
  await window.getByTestId("question-sheet").waitFor()
  await settle(window)
  await window.keyboard.press("1")
  await window.getByText("Choose one or more").waitFor()
  await window.keyboard.press("Space")
  await window.keyboard.press("ArrowDown")
  await window.keyboard.press("Space")
  await shoot("question-multiple")
  await window.keyboard.press("Enter")
  await window.getByTestId("question-sheet").waitFor({ state: "detached" })
  await window.getByTestId("transcript").getByText("Thanks, I'll write them that way.").waitFor()
  await shoot("question-answered")
}

export const questions: Scenario = { name: "questions", run }
