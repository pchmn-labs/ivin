import {
  type Scenario,
  type Shot,
  openProject,
  openSettings,
  sendUpdateState,
  readyRelease,
} from "../app.ts"

const run = async (shot: Shot) => {
  const { app, window, shoot } = shot
  await openProject(shot)
  await sendUpdateState(app, readyRelease)
  const updateNotification = window.locator(".iv-notification", {
    hasText: "ivin 0.4.0 is ready to install.",
  })
  await updateNotification.waitFor()
  await shoot("update-ready-notification")
  await window.evaluate(() => document.documentElement.setAttribute("data-surface", "relief"))
  await shoot("update-ready-notification-relief")
  await window.evaluate(() => document.documentElement.setAttribute("data-theme", "forest-dark"))
  await shoot("update-ready-notification-relief-dark")
  await window.evaluate(() => {
    document.documentElement.removeAttribute("data-theme")
    document.documentElement.setAttribute("data-surface", "flat")
  })
  // It stays until closed, and would cover the captures that follow.
  await updateNotification.locator("[aria-label=Close]").click()
  await updateNotification.waitFor({ state: "detached" })
  await window.getByRole("button", { name: "Restart to update" }).hover()
  await window.getByText("ivin 0.4.0 is ready. Restart to update.").waitFor()
  await shoot("update-ready")
  await sendUpdateState(app, { kind: "failed", current: "0.3.2", reason: "notWritable" })
  await window.getByRole("button", { name: "Update failed" }).hover()
  await window.getByText(/Move ivin to a folder you can write to/).waitFor()
  await shoot("update-failed")
  await sendUpdateState(app, { kind: "idle", current: "0.3.2" })
  const sections = await openSettings(window)
  await sections.getByRole("button", { name: "Updates" }).click()
  await window.getByRole("heading", { name: "Updates" }).waitFor()
  await shoot("settings-updates")
  await sendUpdateState(app, readyRelease)
  await window.getByText("What's new in 0.4.0").waitFor()
  await shoot("settings-updates-ready")
}

export const updates: Scenario = { name: "updates", run }
