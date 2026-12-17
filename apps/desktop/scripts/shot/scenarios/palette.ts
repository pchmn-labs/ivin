import { type Scenario, type Shot, openProject, askHowManyFiles } from "../app.ts"

const run = async (shot: Shot) => {
  const { window, shoot } = shot
  await openProject(shot)
  await askHowManyFiles(window)
  const modKey = process.platform === "darwin" ? "Meta" : "Control"
  await window.getByRole("textbox", { name: "Message" }).click()
  await window.keyboard.press(`${modKey}+Shift+P`)
  const palette = window.getByRole("combobox", { name: "Search sessions and commands" })
  await palette.waitFor()
  await shoot("command-palette")
  await window.keyboard.type("model")
  await shoot("command-palette-search")
  await window.keyboard.press("Enter")
  await window.getByRole("img", { name: "Current" }).waitFor()
  await shoot("command-palette-choices")
  await window.keyboard.press("Escape")
  await window.keyboard.press("Escape")
  await palette.waitFor({ state: "detached" })
  await window.keyboard.press(`${modKey}+K`)
  const goToSession = window.getByRole("combobox", { name: "Search sessions and commands" })
  await goToSession.waitFor()
  await shoot("go-to-session")
  await window.keyboard.press("Escape")
  await goToSession.waitFor({ state: "detached" })
}

export const palette: Scenario = { name: "palette", run }
