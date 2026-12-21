import { type Scenario, type Shot, openProject, openSettings, sendUpdateState } from "../app.ts"

// An old version, so the latest one the check finds online is always newer; its update fails.
const fakeClaude = `#!/bin/sh
case "$1" in
  --version) echo "2.1.0 (Claude Code)" ;;
  *) exit 1 ;;
esac
`

const run = async (shot: Shot) => {
  const { app, window, shoot } = shot
  await openProject(shot)
  const sections = await openSettings(window)
  await sections.getByRole("button", { name: "Agents" }).click()
  await window.getByRole("button", { name: "Check for updates" }).click()
  const update = window.getByRole("button", { name: "Update Claude" })
  await update.waitFor()
  await shoot("settings-agents-update")
  await update.click()
  await window.getByText(/Claude was not updated/).waitFor()
  await shoot("settings-agents-update-failed")
  await window.getByRole("button", { name: "Back to sessions" }).click()
  await sendUpdateState(app, { kind: "idle", current: "0.3.2" })
  await window.getByRole("button", { name: "Agent updates available" }).hover()
  await window.getByText(/is available \(2\.1\.0 installed\)/).waitFor()
  await shoot("sidebar-agent-update")
}

export const agentUpdates: Scenario = { name: "agent-updates", fakeClaude, run }
