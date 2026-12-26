import { sendMessage } from "../../../e2e/session-helpers.ts"
import { type Scenario, type Shot, openProject } from "../app.ts"

const run = async (shot: Shot) => {
  const { window, shoot } = shot
  await openProject(shot)
  await sendMessage(window, "Read the issue in the browser")
  // The turn folds once it ends; unfolding it before would fold it.
  await window.locator('[data-testid="turn-line"][aria-expanded="false"]').last().waitFor()
  await window.getByTestId("turn-line").last().click()
  await window.getByTestId("step-summary").last().click()
  await window.getByText("Took a screenshot").waitFor()
  await shoot("rows")
}

export const browserTools: Scenario = { name: "browser-tools", run }
