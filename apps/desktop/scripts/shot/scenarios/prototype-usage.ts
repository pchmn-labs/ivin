// PROTOTYPE — throwaway captures of the account usage variants.
import { type Scenario, type Shot, askHowManyFiles, openProject } from "../app.ts"

const pick = (shot: Shot, variant: string, state: string) =>
  shot.window.evaluate(
    ([v, s]) => {
      localStorage.setItem("prototype-usage-variant", v!)
      localStorage.setItem("prototype-usage-state", s!)
    },
    [variant, state],
  )

const run = async (shot: Shot) => {
  const { window, shoot } = shot
  await openProject(shot)
  await askHowManyFiles(window)
  for (const variant of ["C4"]) {
    for (const state of ["claude", "agy"]) {
      await pick(shot, variant, state)
      await window.getByRole("button", { name: state, exact: true }).click()
      await window.getByRole("button", { name: state === "claude" ? "agy" : "claude", exact: true }).click()
      await window.getByRole("button", { name: state, exact: true }).click()
      const trigger = window.locator("button[aria-haspopup=dialog]").filter({ hasText: /Usage|tokens|%/ }).last()
      await shoot(`${variant}-${state}-closed`)
      await trigger.click()
      await window.getByText(/Reading the usage/).waitFor({ state: "detached" })
      await shoot(`${variant}-${state}`)
      await window.keyboard.press("Escape")
      await window.mouse.move(0, 0)
      await shoot(`${variant}-${state}-after`)
    }
  }
}

export const prototypeUsage: Scenario = { name: "prototype-usage", run }
