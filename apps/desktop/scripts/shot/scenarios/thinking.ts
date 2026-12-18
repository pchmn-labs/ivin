import { sendMessage } from "../../../e2e/session-helpers.ts"
import { type Scenario, type Shot, openProject, askHowManyFiles, newSession } from "../app.ts"

const run = async (shot: Shot) => {
  const { window, shoot } = shot
  await openProject(shot)
  await askHowManyFiles(window)
  await sendMessage(window, "Think about the empty order list")
  await window.getByTestId("thought-heading").locator(".iv-shimmer").waitFor()
  await shoot("streaming")
  await newSession(window)
  await sendMessage(window, "Think between the calls")
  await window
    .getByTestId("transcript")
    .getByText("The list now starts from an empty array.")
    .waitFor()
  // The turn folds once it ends; unfolding it before would fold it.
  const turnLine = window.getByTestId("turn-line").last()
  await window.locator('[data-testid="turn-line"][aria-expanded="false"]').last().waitFor()
  await turnLine.click()
  await window.getByTestId("step-summary").last().click()
  await window.getByTestId("thinking").last().click()
  await window.getByText("A default empty array fixes the crash", { exact: false }).last().waitFor()
  await shoot("rows")
  await newSession(window)
  await sendMessage(window, "Think with titles")
  await window.locator('[data-testid="turn-line"][aria-expanded="false"]').last().waitFor()
  await window.getByTestId("turn-line").last().click()
  await window.getByText("Planning the fix").waitFor()
  await shoot("headings")
}

export const thinking: Scenario = { name: "thinking", run }
