// PROTOTYPE — throwaway captures of the file chip variants (#902).
import { sendMessage } from "../../../e2e/session-helpers.ts"
import { type Scenario, type Shot, openProject, settle } from "../app.ts"

const run = async (shot: Shot) => {
  const { window, shoot } = shot
  await openProject(shot)
  await sendMessage(window, "Where is the order total computed?")
  const answer = window.getByTestId("transcript").getByText(/computed in/).last()
  await answer.waitFor()
  for (const variant of ["A", "B", "E"]) {
    await window.evaluate((v) => (window as unknown as Record<string, (v: string) => void>)["prototypeFileChip"]!(v), variant)
    await window.mouse.move(0, 0)
    await settle(window)
    await shoot(variant)
  }
  await window.getByText("the order list").hover()
  await settle(window)
  await shoot("D-hover-link")
  await window.locator(".prototype-file-chip").first().hover()
  await settle(window)
  await shoot("D-hover-chip")
  await window.mouse.move(0, 0)
  await window.evaluate(() => document.documentElement.setAttribute("data-theme", "forest-dark"))
  for (const variant of ["A", "B", "E"]) {
    await window.evaluate((v) => (window as unknown as Record<string, (v: string) => void>)["prototypeFileChip"]!(v), variant)
    await settle(window)
    await shoot(`${variant}-dark`)
  }
}

export const prototypeFileChip: Scenario = { name: "prototype-file-chip", run }
