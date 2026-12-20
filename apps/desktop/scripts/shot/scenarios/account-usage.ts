import { type Scenario, type Shot, askHowManyFiles, openProject } from "../app.ts"

const run = async (shot: Shot) => {
  const { window, shoot } = shot
  await openProject(shot)
  await askHowManyFiles(window)
  const button = window.getByTestId("account-usage")
  await button.click()
  await window.getByText("Five hour · Gemini", { exact: true }).waitFor()
  await shoot("account-usage")
  await window.keyboard.press("Escape")
  await window.getByText("Five hour · Gemini", { exact: true }).waitFor({ state: "detached" })
  await button.hover()
  await window.getByText("Five hour · Gemini · 71% used").waitFor()
  await shoot("account-usage-last-read")
}

export const accountUsage: Scenario = { name: "account-usage", run }
