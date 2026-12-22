import { type Scenario, type Shot, openProject, openSettings, mod } from "../app.ts"

const run = async (shot: Shot) => {
  const { window, sidebar, shoot } = shot
  await openProject(shot)
  const settingsSections = await openSettings(window)
  await settingsSections.getByRole("button", { name: "Appearance" }).click()
  const choose = async (field: string, option: string) => {
    await window.getByRole("combobox", { name: field }).click()
    await window.getByRole("option", { name: option }).click()
    await window.getByRole("listbox").waitFor({ state: "detached" })
  }
  await choose("Layout", "Floating cards")
  await window.getByRole("button", { name: "Back to sessions" }).click()
  await window.getByRole("button", { name: "Toggle sidebar" }).click()
  await shoot("panels-sidebar-hidden")
  await window.getByRole("button", { name: "Toggle sidebar" }).click()
  await window.keyboard.press(`${mod}+Comma`)
  await settingsSections.getByRole("button", { name: "Appearance" }).click()
  await choose("Projects", "Strip")
  await window.getByRole("combobox", { name: "Layout" }).click()
  await window.getByRole("listbox").waitFor()
  await shoot("settings-select-open")
  await window.evaluate(() => document.documentElement.setAttribute("data-theme", "forest-dark"))
  await shoot("settings-select-open-dark")
  await window.evaluate(() => document.documentElement.setAttribute("data-surface", "relief"))
  await shoot("settings-select-open-relief-dark")
  await window.evaluate(() => {
    document.documentElement.removeAttribute("data-theme")
    document.documentElement.setAttribute("data-surface", "flat")
  })
  await window.getByRole("option", { name: "One plane" }).click()
  await window.getByRole("listbox").waitFor({ state: "detached" })
  await shoot("settings-appearance")
  await window.getByRole("button", { name: "Back to sessions" }).click()
  await window.getByRole("group", { name: "Projects" }).waitFor()
  await shoot("one-plane")
  await window.getByRole("button", { name: "Toggle sidebar" }).click()
  await shoot("one-plane-sidebar-hidden")
  await window.getByRole("button", { name: "Toggle sidebar" }).click()
  await window.keyboard.press(`${mod}+Comma`)
  await window
    .getByRole("navigation", { name: "Settings sections" })
    .getByRole("button", { name: "Appearance" })
    .click()
  await choose("Projects", "Rail")
  await window.getByRole("button", { name: "Back to sessions" }).click()
  // The narrowest sidebar, where the project row must still hold its tabs and Project actions.
  await window.evaluate(() =>
    document
      .querySelector<HTMLElement>(".iv-app__card")
      ?.style.setProperty("--iv-card-width", "240px"),
  )
  await sidebar.getByRole("tab", { name: /^Changes/ }).click()
  await shoot("narrowest-sidebar-rail")
  await window.evaluate(() =>
    document.querySelector<HTMLElement>(".iv-app__card")?.style.removeProperty("--iv-card-width"),
  )
}

export const layout: Scenario = { name: "layout", run }
