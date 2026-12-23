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
  // The latest version comes from the npm registry.
  await update.waitFor({ timeout: 30_000 })
  await shoot("settings-agents-update")
  await update.click()
  await window.getByText(/Claude was not updated/).waitFor()
  await shoot("settings-agents-update-failed")
  await window.getByRole("button", { name: "Back to sessions" }).click()
  await sendUpdateState(app, { kind: "idle", current: "0.3.2" })
  const agents = window.getByRole("button", { name: "Agent updates: Claude" })
  await agents.waitFor()
  await shoot("sidebar-agent-update")
  await sendUpdateState(app, {
    kind: "ready",
    current: "0.3.2",
    version: "0.4.0",
    notes: "",
    url: "https://github.com/pchmn-labs/ivin/releases/tag/v0.4.0",
  })
  await agents.click()
  await window.getByText(/Claude was not updated/).waitFor()
  await shoot("sidebar-agent-update-failed")
}

export const agentUpdates: Scenario = { name: "agent-updates", fakeClaude, run }
