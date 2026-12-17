import { type Scenario, type Shot, openProject } from "../app.ts"

const run = async (shot: Shot) => {
  const { window, shoot } = shot
  await openProject(shot)
  const terminalButton = window.getByRole("button", { name: "Terminal", exact: true })
  await terminalButton.waitFor()
  await shoot("session-actions")
  await terminalButton.click()
  const terminal = window.locator(".xterm")
  await terminal.waitFor()
  await terminal.click()
  await window.keyboard.type("ls\ngit log --oneline -5\n")
  // The terminal draws on a canvas, so its output has no text to wait for.
  await window.waitForTimeout(1200)
  await shoot("terminal-output")
  // Off macOS, Ctrl+F goes to the shell.
  await window.keyboard.press(process.platform === "darwin" ? "Meta+F" : "Control+Shift+F")
  await window.keyboard.type("src")
  await shoot("terminal-find")
  await window.keyboard.press("Escape")
  await window.getByRole("button", { name: "Open a view" }).click()
  await window.getByRole("menuitem", { name: /Terminal/ }).waitFor()
  await shoot("terminal-launcher-menu")
  await window.keyboard.press("Escape")
  await terminal.click()
  await window.keyboard.type("exit 1\n")
  await window.getByText("The shell exited with code 1.").waitFor()
  await shoot("terminal-exited")
}

export const terminal: Scenario = { name: "terminal", run }
