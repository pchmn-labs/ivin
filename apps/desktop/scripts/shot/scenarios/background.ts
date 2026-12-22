import { sendMessage } from "../../../e2e/session-helpers.ts"
import { settle } from "../../../../../tools/capture/capture.ts"
import {
  type Scenario,
  type Shot,
  openProject,
  newSession,
  closeTab,
  startRunningSession,
} from "../app.ts"

const run = async (shot: Shot) => {
  const { window, sidebar, shoot } = shot
  await openProject(shot)
  await startRunningSession(window)
  await newSession(window)
  await closeTab(window, "How many files are there?")
  await window.getByRole("button", { name: "Stop and close" }).click()
  await window.getByRole("dialog").waitFor({ state: "detached" })
  await sidebar
    .getByTestId("inactive-session")
    .filter({ hasText: "How many files are there?" })
    .click()
  // A stopped turn's steps are folded, and a folded step hides its failed calls.
  await window.getByTestId("step-summary").last().click()
  await window.getByText("Not answered:").waitFor()
  await shoot("approval-not-answered")
  // Its next turn starts a task, then makes more calls than a transcript page holds.
  await sendMessage(window, "Start the dev server, then check every order route")
  await window.getByTestId("background-tasks-sheet").waitFor()
  await window
    .getByTestId("transcript")
    .getByText("Every order route answers 200.", { exact: false })
    .waitFor()
  // A tab off screen keeps only the transcript's last page, which no longer holds the task.
  await window.getByTestId("tab").first().click()
  await window.getByTestId("tab").filter({ hasText: "How many files are there?" }).click()
  await settle(window)
  await shoot("background-tasks-folded")
  await window.getByTestId("background-line").click()
  await window.getByTestId("background-task").hover()
  await window.getByTestId("task-details").hover()
  await shoot("background-task-before-page")
  await window.getByTestId("task-stop").hover()
  await shoot("background-task-stop-hover")
  await window.getByTestId("task-details").click()
  const viewSheet = window.getByTestId("view-sheet")
  await viewSheet.getByRole("tab").first().click({ button: "right" })
  await window.getByRole("menuitem", { name: "Beside chat" }).waitFor()
  await shoot("task-view-move-to")
  await window.getByRole("menuitem", { name: "Beside chat" }).click()
  await viewSheet.waitFor({ state: "detached" })
  await shoot("task-view-beside-chat")
  await window
    .getByRole("region", { name: "Open files" })
    .getByRole("tab")
    .first()
    .click({ button: "right" })
  await window.getByRole("menuitem", { name: "Close", exact: true }).click()
  await window.getByTestId("background-task").hover()
  await window.getByTestId("task-stop").click()
  await window.getByTestId("task-stopping").waitFor()
  await window.getByText("Stopped", { exact: true }).waitFor()
  await shoot("background-task-stopped")
  await window
    .getByTestId("session-item")
    .filter({ hasText: "How many" })
    .getByTestId("session-title")
    .click({ button: "right" })
  await window.getByRole("menuitem", { name: "Copy scripted agent session ID" }).waitFor()
  await shoot("session-row-context-menu")
  await window.keyboard.press("Escape")
  await sendMessage(window, "Review the branch against the standards")
  await window.getByText("The review is done: two violations to fix.").first().waitFor()
  const reviewRow = window
    .getByTestId("background-task")
    .filter({ hasText: "Standards review of branch" })
  await reviewRow.hover()
  await shoot("background-tasks-list")
  await reviewRow.getByTestId("task-details").click()
  await window.getByTestId("task-prompt").waitFor()
  await shoot("subagent-prompt-and-message")
  await window.getByTestId("view-sheet").getByRole("button", { name: "Close" }).last().click()
  await window.getByTestId("view-sheet").waitFor({ state: "detached" })
}

export const background: Scenario = { name: "background", run }
