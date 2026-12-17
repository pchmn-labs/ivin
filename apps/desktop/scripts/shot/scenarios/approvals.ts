import { sendMessage } from "../../../e2e/session-helpers.ts"
import { type Scenario, type Shot, openProject, pasteScreenshot } from "../app.ts"

const run = async (shot: Shot) => {
  const { window, box, shoot } = shot
  await openProject(shot)
  await sendMessage(window, "Does the orders folder type check?")
  await window.getByText("Approval needed").waitFor()
  await shoot("sent-message-approval")
  await window.getByRole("radio", { name: "Allow" }).focus()
  await window.keyboard.press("Enter")
  await window.getByText("Approval needed").waitFor({ state: "detached" })
  await window
    .getByTestId("transcript")
    .getByText("The orders folder type checks with no error.")
    .waitFor()
  await shoot("sent-message-after-approval")
  await sendMessage(window, "Run the tests")
  await window.getByText("Approval needed").waitFor()
  await shoot("approval")
  await window.getByRole("textbox", { name: "Message" }).click()
  await window.keyboard.type("Leave the e2e tests out of this, they fail like this: ")
  await pasteScreenshot(box)
  await window.getByTestId("draft-images").waitFor()
  await window.keyboard.press("Enter")
  await window.getByTestId("composer-pending").waitFor()
  await shoot("steer-pending")
  await window.getByRole("radio", { name: "Allow" }).focus()
  await window.keyboard.press("Enter")
  await window.getByTestId("turn-steer").waitFor()
  await window.getByTestId("composer-pending").waitFor({ state: "detached" })
  await shoot("steer")
  await window.locator('[data-testid="turn"][data-live] [data-testid="turn-line"]').hover()
  await shoot("turn-live-hover")
}

export const approvals: Scenario = { name: "approvals", run }
