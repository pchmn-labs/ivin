import { sendMessage } from "../../../e2e/session-helpers.ts"
import { type Scenario, type Shot, openProject } from "../app.ts"

const run = async (shot: Shot) => {
  const { window, shoot } = shot
  await openProject(shot)
  await sendMessage(window, "/usage")
  await window.getByTestId("usage-report").waitFor()
  await shoot("antigravity")
  await window.evaluate(() => document.documentElement.setAttribute("data-theme", "forest-dark"))
  await shoot("antigravity-dark")
}

export const usage: Scenario = { name: "usage", run }
