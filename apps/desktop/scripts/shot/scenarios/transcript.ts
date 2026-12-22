import { mkdirSync } from "node:fs"
import { sendMessage } from "../../../e2e/session-helpers.ts"
import { settle } from "../../../../../tools/capture/capture.ts"
import { type Scenario, type Shot, openProject, askHowManyFiles, scrollUpTo } from "../app.ts"

const run = async (shot: Shot) => {
  const { window, shoot } = shot
  await openProject(shot)
  // The answer shows this picture, an empty session standing for the empty order list.
  mkdirSync("/tmp/ivin-shot", { recursive: true })
  await window.screenshot({ path: "/tmp/ivin-shot/empty-orders.png" })
  await askHowManyFiles(window)
  await sendMessage(
    window,
    "The order list crashes on an empty page (#49), can you fix it? https://github.com/acme/checkout-kit/pull/12 did it for their lists.",
  )
  await window
    .getByTestId("transcript")
    .getByText("pnpm test src/orders", { exact: false })
    .last()
    .waitFor()
  // The answer is taller than the view, so the transcript follows its end, past the turn's label.
  await scrollUpTo(window, window.getByText(/^Worked for/).last())
  await shoot("turn-folded")
  // A focused composer draws its focus border, not its relief edge.
  await window.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    document.documentElement.setAttribute("data-surface", "relief")
  })
  await shoot("relief")
  await window.evaluate(() => document.documentElement.setAttribute("data-theme", "forest-dark"))
  await shoot("relief-dark")
  await window.evaluate(() => {
    document.documentElement.removeAttribute("data-theme")
    document.documentElement.setAttribute("data-surface", "flat")
  })
  await window
    .getByRole("listbox", { name: "Jump to a message" })
    .getByRole("option")
    .first()
    .hover()
  await window.getByTestId("message-card").waitFor()
  await shoot("message-marks")
  await window.mouse.move(0, 400)
  const sentence = await window
    .getByTestId("transcript")
    .getByText("The scripted answer: this project has 3 files", { exact: false })
    .last()
    .boundingBox()
  await window.mouse.move(sentence!.x + 160, sentence!.y + 12)
  await window.mouse.down()
  await window.mouse.move(sentence!.x + 440, sentence!.y + 12, { steps: 8 })
  await window.mouse.up()
  await window.getByRole("toolbar", { name: "Actions on the selected text" }).waitFor()
  await shoot("selection-actions")
  await window.evaluate(() => document.documentElement.setAttribute("data-theme", "forest-dark"))
  await shoot("selection-actions-dark")
  await window.evaluate(() => document.documentElement.removeAttribute("data-theme"))
  await window.keyboard.press("Escape")
  await window.mouse.click(0, 400)
  await window
    .getByTestId("transcript-item")
    .filter({ has: window.getByTestId("message-actions") })
    .first()
    .hover()
  await shoot("message-actions")
  await window.evaluate(() => document.documentElement.setAttribute("data-theme", "forest-dark"))
  await shoot("message-actions-dark")
  await window.evaluate(() => document.documentElement.removeAttribute("data-theme"))
  // Stands for the transcript.messageActions setting.
  await window.evaluate(() =>
    document.querySelector(".iv-transcript")?.setAttribute("data-message-actions", "floating"),
  )
  const answer = window.locator('[data-testid="message-actions"]').last().locator("..")
  await window.getByTestId("transcript").evaluate((list) => (list.scrollTop = list.scrollHeight))
  await settle(window)
  const answerBox = (await answer.boundingBox())!
  await window.mouse.move(answerBox.x + 40, answerBox.y + answerBox.height - 20)
  await shoot("message-actions-floating")
  await window.evaluate(() => document.documentElement.setAttribute("data-theme", "forest-dark"))
  await shoot("message-actions-floating-dark")
  await window
    .getByTestId("transcript-item")
    .filter({ has: window.locator('[data-role="user"]') })
    .last()
    .hover({ position: { x: 12, y: 12 } })
  await shoot("message-actions-floating-user-dark")
  await window.evaluate(() => {
    document.documentElement.removeAttribute("data-theme")
    document.querySelector(".iv-transcript")?.setAttribute("data-message-actions", "inline")
  })
  // Pins: a part of the answer over text and code, and the question of its turn pinned whole.
  await window.mouse.move(0, 400)
  const fixed = window.getByTestId("transcript").getByText("Fixed.", { exact: false }).last()
  await fixed.scrollIntoViewIfNeeded()
  const fixedLine = (await fixed.boundingBox())!
  await window.mouse.move(fixedLine.x + 1, fixedLine.y + 12)
  await window.mouse.down()
  await window.mouse.move(fixedLine.x + 330, fixedLine.y + 12, { steps: 8 })
  await window.mouse.up()
  await window.getByRole("button", { name: "Pin selection" }).click()
  await window.locator(".iv-message-highlights__box").first().waitFor()
  const question = window
    .getByTestId("transcript-item")
    .filter({ has: window.locator('.iv-message-actions[data-role="user"]') })
    .last()
  await question.scrollIntoViewIfNeeded()
  await question.hover()
  await question.getByRole("button", { name: "Pin", exact: true }).click()
  await question.locator(".iv-message-gutter").waitFor()
  await window.mouse.move(0, 400)
  await shoot("pins")
  const pinnedBox = (await window.locator(".iv-message-highlights__box").first().boundingBox())!
  await window.mouse.move(pinnedBox.x + 20, pinnedBox.y + 10)
  await window.locator(".iv-message-highlights__action").waitFor()
  await shoot("pins-unpin")
  await window
    .getByRole("listbox", { name: "Jump to a message" })
    .getByRole("option")
    .last()
    .hover()
  await window.getByTestId("message-card").waitFor()
  await shoot("pins-mark-card")
  await window.mouse.move(0, 400)
  await window.getByRole("button", { name: "Pins" }).click()
  await window.getByTestId("pin-row").first().waitFor()
  await shoot("pins-card")
  await window.evaluate(() => document.documentElement.setAttribute("data-theme", "forest-dark"))
  await shoot("pins-card-dark")
  await window.evaluate(() => document.documentElement.removeAttribute("data-theme"))
  await window.keyboard.press("Escape")
  await window.mouse.move(0, 400)
  await window.getByRole("link", { name: "Issue #49" }).first().hover()
  await window.getByLabel("The order list crashes on an empty page").waitFor()
  await shoot("issue-reference")
  await window.mouse.move(0, 400)
  await window.getByRole("link", { name: "acme/checkout-kit#12" }).first().hover()
  await window.getByLabel("Render an empty state when a list has no rows").waitFor()
  await shoot("issue-reference-url")
  await window.mouse.move(0, 400)
  await window
    .getByTestId("transcript")
    .getByText("export function OrderList({", { exact: false })
    .last()
    .hover()
  await window.getByRole("button", { name: "Copy" }).last().waitFor()
  await shoot("answer-code-copy")
  const answerImage = window.getByRole("button", {
    name: "Open image: The order list on a fresh account",
  })
  await answerImage.scrollIntoViewIfNeeded()
  await shoot("answer-image")
  await answerImage.click()
  await window.getByRole("dialog").getByRole("heading", { name: "empty-orders.png" }).waitFor()
  await shoot("answer-image-viewer")
  await window.keyboard.press("Escape")
  await window.getByRole("dialog").waitFor({ state: "detached" })
  await scrollUpTo(window, window.getByTestId("turn-line").last())
  await window.getByTestId("turn-line").last().click()
  await window.getByTestId("turn-step").first().waitFor()
  await shoot("turn-unfolded")
  await window.getByTestId("step-summary").filter({ hasText: "Edited 3 files" }).click()
  await window
    .getByRole("button", { name: /^list\.tsx/ })
    .first()
    .hover()
  await window.getByLabel("Change preview").waitFor()
  await shoot("edit-change-preview")
  await window
    .getByLabel("Change preview")
    .locator(".iv-diff-text")
    .evaluate((diff) => diff.scrollTo({ left: diff.scrollWidth }))
  await shoot("edit-change-preview-scrolled")
  await window.mouse.move(0, 400)
  await window.getByRole("region", { name: "Changed files" }).last().scrollIntoViewIfNeeded()
  await shoot("changed-files")
  await window
    .getByRole("region", { name: "Changed files" })
    .last()
    .getByRole("button", { name: /^list\.tsx/ })
    .hover()
  await window.getByLabel("Change preview").waitFor()
  await shoot("changed-files-change-preview")
  await window.mouse.move(0, 400)
  await window
    .getByRole("region", { name: "Changed files" })
    .last()
    .getByRole("button", { name: /^page\.ts/ })
    .click()
  await window.getByTestId("outside-diff").waitFor()
  await shoot("outside-diff")
  await window
    .getByRole("region", { name: "Open files" })
    .getByRole("tab")
    .first()
    .click({ button: "right" })
  await window.getByRole("menuitem", { name: "Close", exact: true }).click()
  await window.getByTestId("tab").first().click({ button: "right" })
  await window.getByRole("menuitem", { name: "Close", exact: true }).waitFor()
  await shoot("session-tab-menu")
  await window.keyboard.press("Escape")
}

export const transcript: Scenario = { name: "transcript", run }
