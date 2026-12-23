import { sendMessage } from "../../../e2e/session-helpers.ts"
import { type Scenario, type Shot, askHowManyFiles, openProject } from "../app.ts"

const run = async (shot: Shot) => {
  const { window, shoot } = shot
  await openProject(shot)
  await askHowManyFiles(window)
  await sendMessage(
    window,
    "The order list crashes on an empty page (#49), can you fix it? https://github.com/acme/checkout-kit/pull/12 did it for their lists.",
  )
  const transcript = window.getByTestId("transcript")
  await transcript.getByText("pnpm test src/orders", { exact: false }).last().waitFor()
  const fixed = transcript.getByText("Fixed.", { exact: false }).last()
  await fixed.scrollIntoViewIfNeeded()
  const line = (await fixed.boundingBox())!
  await window.mouse.move(line.x + 1, line.y + 12)
  await window.mouse.down()
  await window.mouse.move(line.x + 330, line.y + 12, { steps: 8 })
  await window.mouse.up()
  await window.getByRole("button", { name: "Quote selection" }).waitFor()
  await shoot("selection-menu")
  await window.getByRole("button", { name: "Quote selection" }).click()
  await window.keyboard.type("Is there a test for it?")
  const question = window
    .getByTestId("transcript-item")
    .filter({ has: window.locator('.iv-message-actions[data-role="user"]') })
    .last()
  await question.scrollIntoViewIfNeeded()
  await question.hover({ position: { x: 12, y: 12 } })
  await question.getByRole("button", { name: "Quote", exact: true }).click()
  await window.keyboard.type("And close the issue.")
  await window.mouse.move(0, 400)
  await shoot("draft")
  await window.keyboard.press("Enter")
  const sent = transcript.getByRole("button", { name: /^Go to the quoted text/ })
  await sent.last().waitFor()
  await sent.last().scrollIntoViewIfNeeded()
  await shoot("sent")
  await window.evaluate(() => document.documentElement.setAttribute("data-theme", "forest-dark"))
  await shoot("sent-dark")
  await window.evaluate(() => document.documentElement.removeAttribute("data-theme"))
  await sent.first().click()
  await shoot("jump")
}

export const quotes: Scenario = { name: "quotes", run }
