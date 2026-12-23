import { type Scenario, type Shot, openProject } from "../app.ts"

const run = async (shot: Shot) => {
  const { window, shoot } = shot
  await openProject(shot)
  const box = window.getByRole("textbox", { name: "Message" })
  await box.fill("/usage")
  await window.getByRole("option", { name: /^\/usage/ }).click()
  // The pick adds a space and sends nothing.
  await box.press("Enter")
  await window.getByTestId("usage-report").waitFor()
  await shoot("antigravity")
  await window.evaluate(() => document.documentElement.setAttribute("data-theme", "forest-dark"))
  await shoot("antigravity-dark")
}

export const usage: Scenario = { name: "usage", run }
