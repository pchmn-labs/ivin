import { sendMessage } from "../../../e2e/session-helpers.ts"
import {
  type Scenario,
  type Shot,
  openProject,
  newSession,
  askHowManyFiles,
  closeTab,
} from "../app.ts"

const run = async (shot: Shot) => {
  const { window, sidebar, shoot } = shot
  await openProject(shot)
  await askHowManyFiles(window)
  await newSession(window)
  await sendMessage(window, "Fix the empty order page")
  await window
    .getByTestId("transcript")
    .getByText(/^Worked for .* tool calls/)
    .waitFor()
  await newSession(window)
  await closeTab(window, "How many files are there?")
  await closeTab(window, "Fix the empty order page")
  await sidebar.getByText(/^Inactive sessions/).click()
  await sidebar.getByTestId("inactive-session").nth(1).waitFor()
  await shoot("inactive-sessions")
  await sidebar.getByText(/^Inactive sessions/).hover()
  await sidebar.getByRole("button", { name: "Actions for the inactive sessions" }).click()
  await window.getByRole("menuitem", { name: "Archive all" }).hover()
  await shoot("inactive-sessions-menu")
  await window.getByRole("menuitem", { name: "Delete all…" }).click()
  await window.getByRole("dialog").waitFor()
  await shoot("delete-all-inactive")
  await window.getByRole("dialog").getByRole("button", { name: "Cancel" }).click()
  await window.getByRole("dialog").waitFor({ state: "detached" })
  const inactive = sidebar.getByTestId("inactive-session").first()
  await inactive.hover()
  await inactive.getByRole("button", { name: /^Actions for/ }).click()
  await window.getByRole("menuitem", { name: "Archive" }).waitFor()
  await window.getByRole("menuitem", { name: "Archive" }).hover()
  await shoot("session-menu")
  await window.getByRole("menuitem", { name: "Archive" }).click()
  await window.getByRole("menuitem").first().waitFor({ state: "detached" })
  await window.keyboard.press(process.platform === "darwin" ? "Meta+Shift+A" : "Control+Shift+A")
  await sidebar.getByTestId("archived-session").first().waitFor()
  await shoot("archived-sessions")
  await window.keyboard.press("Escape")
}

export const sessions: Scenario = { name: "sessions", run }
