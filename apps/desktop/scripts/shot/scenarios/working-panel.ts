import type { Locator } from "@playwright/test"
import { settle } from "../../../../../tools/capture/capture.ts"
import { type Scenario, type Shot, openProject, closeTab, startRunningSession } from "../app.ts"

const run = async (shot: Shot) => {
  const { window, sidebar, shoot } = shot
  await openProject(shot)
  await startRunningSession(window)
  await window
    .getByRole("main")
    .getByRole("button", { name: "New session", exact: true })
    .first()
    .click()
  await sidebar.getByTestId("working-session").waitFor()
  await shoot("working-panel")
  await sidebar
    .getByTestId("working-panel")
    .getByText(/^Working ·/)
    .click()
  await sidebar.getByTestId("working-session").waitFor({ state: "hidden" })
  await shoot("working-panel-folded")
  await sidebar
    .getByTestId("working-panel")
    .getByText(/^Working ·/)
    .click()
  await sidebar.getByTestId("working-session").getByRole("button").first().click()
  await sidebar.getByTestId("working-panel").waitFor({ state: "detached" })
  // Held halfway, then sent back with Escape so the scenario keeps its order.
  const holdDrag = async (item: Locator, dx: number, dy: number, name: string) => {
    const box = (await item.boundingBox())!
    const x = box.x + Math.min(40, box.width / 2)
    const y = box.y + box.height / 2
    await window.mouse.move(x, y)
    await window.mouse.down()
    await window.mouse.move(x + dx, y + dy, { steps: 12 })
    await shoot(name)
    await window.keyboard.press("Escape")
    await window.mouse.up()
    await settle(window)
  }
  const tabs = window.getByTestId("tab")
  await holdDrag(tabs.first(), (await tabs.nth(1).boundingBox())!.width * 1.4, 0, "tab-drag")
  const rows = sidebar.getByTestId("session-item")
  if ((await rows.count()) > 1)
    await holdDrag(
      rows.first(),
      0,
      (await rows.nth(1).boundingBox())!.height * 1.4,
      "session-row-drag",
    )
  await closeTab(window, "How many files are there?")
  await window.getByRole("button", { name: "Stop and close" }).waitFor()
  await shoot("close-running-tab")
}

export const workingPanel: Scenario = { name: "working-panel", run }
