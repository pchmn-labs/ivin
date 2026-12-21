// PROTOTYPE for #925, throwaway.
import { type Scenario, type Shot, openProject } from "../app.ts"

const run = async (shot: Shot) => {
  const { window, shoot } = shot
  await openProject(shot)
  await window.evaluate(() => localStorage.setItem("ivin-prototype-925", JSON.stringify({ variant: "C" })))
  await window.evaluate(() => void globalThis.open("https://mail.northwind.example/inbox"))
  await window.locator(".proto-switcher").waitFor()
  // A capture waits for animations to end, so the passing cues are frozen at full strength.
  await window.addStyleTag({
    content:
      ".proto-a-hl,.proto-a-flash,.proto-b-ripple,.proto-b-keycap,.proto-b-finder,.proto-c-spot,.proto-c-shot,.proto-c1-outline,.proto-c3-outline,.proto-c2-label,.proto-c2-press{animation:none!important}.proto-a-flash{opacity:.5}",
  })
  const button = (name: string) =>
    window.locator(".proto-switcher button", { hasText: new RegExp(`^${name}$`) })
  for (const variant of ["C", "C1", "C2", "C3"]) {
    await window.locator(".proto-switcher__label", { hasText: `${variant} (` }).waitFor()
    await button("type").click()
    await window.waitForTimeout(700)
    await shoot(`${variant}-type`)
    await window.waitForTimeout(1800)
    await button("click").click()
    await window.waitForTimeout(500)
    await shoot(`${variant}-click`)
    await window.waitForTimeout(1800)
    await button("screenshot").click()
    await window.waitForTimeout(420)
    await shoot(`${variant}-screenshot`)
    await window.waitForTimeout(2500)
    await button("→").click()
  }
}

export const agentFeedbackPrototype: Scenario = { name: "agent-feedback-prototype", run }
