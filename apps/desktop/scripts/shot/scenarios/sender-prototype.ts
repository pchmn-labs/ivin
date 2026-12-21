// PROTOTYPE for #927, throwaway.
import { type Scenario, type Shot, askHowManyFiles, openProject } from "../app.ts"

const run = async (shot: Shot) => {
  const { window, shoot } = shot
  await openProject(shot)
  await window.evaluate(() => localStorage.removeItem("ivin-prototype-927"))
  await askHowManyFiles(window)
  await window.locator(".proto-switcher").waitFor()
  const next = window.locator(".proto-switcher button", { hasText: /^→$/ })
  const sender = window.locator(".proto-switcher__sender")
  for (const variant of ["A", "B", "C"]) {
    await window.locator(".proto-switcher__label", { hasText: `${variant} (` }).waitFor()
    for (const kind of ["session", "plugin", "miniApp"]) {
      await window.locator(".proto-switcher__sender", { hasText: `sender: ${kind}` }).waitFor()
      await shoot(`${variant}-${kind}`)
      await sender.click()
    }
    // Back to session after "none".
    await sender.click()
    await next.click()
  }
}

export const senderPrototype: Scenario = { name: "sender-prototype", run }
