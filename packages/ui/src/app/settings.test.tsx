import { ShellCommandNotOurs, ShellFoldersRefused } from "@ivin/contracts/cli"
import type { HarnessVersion } from "@ivin/contracts/server"
import { defaultSettings } from "@ivin/contracts/setting"
import { afterEach, expect, test, vi } from "vitest"
import { page, userEvent } from "vitest/browser"
import { fakeRunOptions } from "../core/fake-server/run-options.ts"
import { untilKeybindings } from "../core/test-app-state.tsx"
import { mountApp, openSection, sections } from "./settings-test-helpers.tsx"

const mod = navigator.platform.includes("Mac") ? "Meta" : "Control"
const stopAgent = () => page.getByRole("switch", { name: "Stop the agent when its tab closes" })
const removeWorktree = () => page.getByRole("switch", { name: "Remove merged worktrees" })
const idleLimit = () => page.getByRole("textbox", { name: "Stop an idle agent after" })
const openSettingsFile = vi.fn<() => Promise<string | null>>()
afterEach(() => openSettingsFile.mockReset())
Object.defineProperty(window, "ivin", {
  configurable: true,
  value: { pickFolder: () => Promise.resolve(null), openSettingsFile },
})

test("⌘, opens the page on its first section, and Escape closes it with the focus back where it was", async () => {
  await mountApp()
  const toggle = page.getByRole("button", { name: "Toggle sidebar" })
  ;(toggle.element() as HTMLElement).focus()

  await userEvent.keyboard(`{${mod}>},{/${mod}}`)
  await expect.element(sections().getByRole("button", { name: "Sessions" })).toHaveFocus()
  await expect.element(page.getByRole("heading", { name: "Sessions" })).toBeVisible()
  await expect.element(stopAgent()).toBeChecked()
  await expect.element(page.getByTestId("project-name")).not.toBeVisible()

  await userEvent.keyboard("{Escape}")
  await expect.element(stopAgent()).not.toBeInTheDocument()
  await expect.element(toggle).toHaveFocus()
})

test("the gear in the sidebar's top row opens the page, and the back arrow closes it", async () => {
  await mountApp()
  const gear = page.getByRole("button", { name: "Settings" })
  await gear.click()
  await expect.element(page.getByRole("heading", { name: "Sessions" })).toBeVisible()

  await page.getByRole("button", { name: "Back to sessions" }).click()
  await expect
    .element(page.getByRole("region", { name: "Sessions" }).getByRole("heading"))
    .toBeVisible()
  await expect
    .element(page.getByRole("button", { name: "Back to sessions" }))
    .not.toBeInTheDocument()
  await expect.element(gear).toHaveFocus()
})

test("the keyboard alone reaches each section and changes its setting", async () => {
  await mountApp()
  await userEvent.keyboard(`{${mod}>},{/${mod}}`)
  await expect.element(sections().getByRole("button", { name: "Sessions" })).toHaveFocus()

  await userEvent.keyboard("{ArrowDown}")
  await expect.element(sections().getByRole("button", { name: "Agents" })).toHaveFocus()
  await expect.element(page.getByRole("heading", { name: "Agents" })).toBeVisible()

  await userEvent.keyboard("{ArrowUp}")
  await expect.element(sections().getByRole("button", { name: "Sessions" })).toHaveFocus()
  await expect.element(removeWorktree()).toBeEnabled()
  ;(removeWorktree().element() as HTMLElement).focus()
  await expect.element(removeWorktree()).toHaveFocus()
  await userEvent.keyboard(" ")
  await expect.element(removeWorktree()).not.toBeChecked()

  await userEvent.keyboard("{Escape}")
  await userEvent.keyboard(`{${mod}>},{/${mod}}`)
  await expect.element(sections().getByRole("button", { name: "Sessions" })).toHaveFocus()
  await expect.element(removeWorktree()).not.toBeChecked()
})

test("a change made outside the page, by the CLI or in the file, shows on its switch", async () => {
  const server = await mountApp()
  await openSection("sessions", "Sessions")
  await expect.element(stopAgent()).toBeChecked()

  server.setUserSettings({
    settings: { ...defaultSettings, tabs: { ...defaultSettings.tabs, stopAgentOnClose: false } },
    problem: null,
  })
  await expect.element(stopAgent()).not.toBeChecked()
})

test("a broken settings.json shows what is wrong and what to do, with the switches disabled", async () => {
  const server = await mountApp()
  await openSection("sessions", "Sessions")
  server.setUserSettings({
    settings: defaultSettings,
    problem: { reason: "notJson", setting: null },
  })

  const alert = page.getByRole("alert")
  await expect.element(alert.getByText("~/.ivin/settings.json is not valid JSON.")).toBeVisible()
  await expect
    .element(alert.getByText(/Fix the file and this page updates as soon as it is valid/))
    .toBeVisible()
  await expect.element(stopAgent()).toBeDisabled()
  await expect.element(stopAgent()).toBeChecked()

  openSettingsFile.mockResolvedValue(null)
  await alert.getByRole("button", { name: "Open settings.json" }).click()
  expect(openSettingsFile).toHaveBeenCalledOnce()

  server.setUserSettings({ settings: defaultSettings, problem: null })
  await expect.element(page.getByRole("alert")).not.toBeInTheDocument()
  await expect.element(stopAgent()).toBeEnabled()
})

test("a failed write shows its message next to the switch, keeps the choice, and Retry saves it", async () => {
  const server = await mountApp()
  await openSection("sessions", "Sessions")
  server.failNextCall("setting.set")

  await stopAgent().click()
  const alert = page.getByRole("alert")
  await expect.element(alert.getByText("The setting was not saved.")).toBeVisible()
  await expect.element(stopAgent()).not.toBeChecked()

  await alert.getByRole("button", { name: "Retry" }).click()
  await expect.element(page.getByRole("alert")).not.toBeInTheDocument()
  await expect.element(stopAgent()).not.toBeChecked()
  expect(server.errorReports.map((report) => report.action)).toContain("setting.set")
})

test("Open settings.json opens the file, and says so when it could not", async () => {
  const server = await mountApp()
  await openSection("sessions", "Sessions")
  const open = sections().getByRole("button", { name: "Open settings.json" })

  openSettingsFile.mockResolvedValue("could not open settings.json: no application")
  await open.click()
  const alert = page.getByRole("alert")
  await expect.element(alert.getByText("~/.ivin/settings.json did not open.")).toBeVisible()
  expect(server.errorReports.map((report) => report.action)).toContain("settings.openFile")

  openSettingsFile.mockResolvedValue(null)
  await alert.getByRole("button", { name: "Retry" }).click()
  await expect.element(page.getByRole("alert")).not.toBeInTheDocument()
  expect(openSettingsFile).toHaveBeenCalledTimes(2)
})

const openAgents = () => openSection("sessions", "Sessions")

test("the idle limit shows its value in minutes, Enter saves a new one, and 0 is accepted as the limit that never stops agents", async () => {
  await mountApp()
  await openAgents()
  await expect.element(idleLimit()).toHaveValue("10")
  await expect.element(page.getByText("minutes", { exact: true })).toBeVisible()

  await idleLimit().fill("30")
  await userEvent.keyboard("{Enter}")
  await expect.element(idleLimit()).toHaveValue("30")

  await userEvent.keyboard("{Escape}")
  await userEvent.keyboard(`{${mod}>},{/${mod}}`)
  await expect.element(idleLimit()).toHaveValue("30")

  await idleLimit().fill("0")
  await userEvent.keyboard("{Enter}")
  await expect.element(idleLimit()).toHaveValue("0")
  await expect.element(page.getByRole("alert")).not.toBeInTheDocument()
})

test("a value that is not a whole number is refused next to the field, keeps what was typed, and nothing is saved", async () => {
  const server = await mountApp()
  await openAgents()

  await idleLimit().fill("1.5")
  await userEvent.keyboard("{Enter}")
  await expect
    .element(page.getByRole("alert").getByText("Enter a whole number of minutes, 0 or more."))
    .toBeVisible()
  await expect.element(idleLimit()).toHaveValue("1.5")
  await expect.element(idleLimit()).toBeInvalid()

  await idleLimit().fill("-3")
  await expect
    .element(page.getByRole("alert").getByText("Enter a whole number of minutes, 0 or more."))
    .toBeVisible()

  await userEvent.keyboard("{Escape}")
  await expect.element(idleLimit()).toHaveValue("10")
  await expect.element(page.getByRole("alert")).not.toBeInTheDocument()
  expect(server.errorReports).toEqual([])
})

test("a failed write of the idle limit shows its message, keeps the typed value, and Retry saves it", async () => {
  const server = await mountApp()
  await openAgents()
  server.failNextCall("setting.set")

  await idleLimit().fill("45")
  await userEvent.keyboard("{Enter}")
  const alert = page.getByRole("alert")
  await expect.element(alert.getByText("The setting was not saved.")).toBeVisible()
  await expect.element(idleLimit()).toHaveValue("45")

  await alert.getByRole("button", { name: "Retry" }).click()
  await expect.element(page.getByRole("alert")).not.toBeInTheDocument()
  await expect.element(idleLimit()).toHaveValue("45")
})

test("the idle limit follows a change made outside the page and is disabled while settings.json is broken", async () => {
  const server = await mountApp()
  await openAgents()

  server.setUserSettings({
    settings: { ...defaultSettings, agents: { ...defaultSettings.agents, stopWhenIdleMinutes: 5 } },
    problem: null,
  })
  await expect.element(idleLimit()).toHaveValue("5")

  server.setUserSettings({
    settings: { ...defaultSettings, agents: { ...defaultSettings.agents, stopWhenIdleMinutes: 5 } },
    problem: { reason: "invalidSetting", setting: "agents.stopWhenIdleMinutes" },
  })
  await expect.element(idleLimit()).toBeDisabled()
  await expect
    .element(
      page
        .getByRole("alert")
        .getByText(
          "agents.stopWhenIdleMinutes in ~/.ivin/settings.json takes a whole number of minutes, 0 or more.",
        ),
    )
    .toBeVisible()
})

const openCommandLine = () => openSection("commandLine", "Command line")

test("Install links ivin into the shell and shows where, then offers to reinstall", async () => {
  await mountApp()
  await openCommandLine()
  await expect
    .element(page.getByText("Not installed. Your agents can run it; your shell cannot."))
    .toBeVisible()

  await page.getByRole("button", { name: "Install" }).click()

  await expect.element(page.getByText("/usr/local/bin/ivin")).toBeVisible()
  await expect.element(page.getByRole("button", { name: "Reinstall" })).toBeVisible()
  await expect.element(page.getByText(/is not on your shell's PATH/)).not.toBeInTheDocument()
})

test("with no folder writable, the page names each folder and its reason, and Retry installs", async () => {
  const server = await mountApp()
  const installed = server.shell.nextInstall
  server.shell.nextInstall = new ShellFoldersRefused({
    folders: [
      { path: "/usr/local/bin", reason: "permissionDenied" },
      { path: "/Users/me/.local/bin", reason: "readOnly" },
    ],
  })
  await openCommandLine()

  await page.getByRole("button", { name: "Install" }).click()
  const alert = page.getByRole("alert")
  await expect
    .element(
      alert.getByText(
        "Not installed. /usr/local/bin: ivin is not allowed to write there. /Users/me/.local/bin: its disk is read-only.",
      ),
    )
    .toBeVisible()

  server.shell.nextInstall = installed
  await alert.getByRole("button", { name: "Retry" }).click()
  await expect.element(page.getByRole("alert")).not.toBeInTheDocument()
  await expect.element(page.getByText("/usr/local/bin/ivin")).toBeVisible()
})

test("an ivin that is not ivin's link is reported, not replaced; a link in a folder off the shell's PATH says to add the folder", async () => {
  const server = await mountApp()
  server.shell.nextInstall = new ShellCommandNotOurs({ path: "/usr/local/bin/ivin" })
  await openCommandLine()

  await page.getByRole("button", { name: "Install" }).click()

  await expect
    .element(
      page
        .getByRole("alert")
        .getByText(
          "Not installed: /usr/local/bin/ivin already exists and is not ivin's. Remove it, then try again.",
        ),
    )
    .toBeVisible()
  await expect.element(page.getByRole("button", { name: "Install" })).toBeVisible()

  server.shell.nextInstall = {
    folder: "/Users/me/.local/bin",
    path: "/Users/me/.local/bin/ivin",
    onPath: false,
  }
  await page.getByRole("button", { name: "Install" }).click()

  await expect.element(page.getByText("/Users/me/.local/bin/ivin")).toBeVisible()
  await expect
    .element(
      page.getByText(
        "/Users/me/.local/bin is not on your shell's PATH: add it, then open a new terminal.",
      ),
    )
    .toBeVisible()
})
test("an install already in place shows when the section opens", async () => {
  const server = await mountApp()
  server.shell.installed = { folder: "/usr/local/bin", path: "/usr/local/bin/ivin", onPath: true }
  await openCommandLine()

  await expect.element(page.getByText("/usr/local/bin/ivin")).toBeVisible()
  await expect.element(page.getByRole("button", { name: "Reinstall" })).toBeVisible()
})

test("the cli.installInShell command opens the Command line section and installs", async () => {
  const server = await mountApp()
  server.setUserKeybindings({
    keybindings: [{ key: "mod+shift+i", command: "cli.installInShell", when: null }],
    problem: null,
  })
  await untilKeybindings((commands) => expect(commands).toContain("cli.installInShell"))

  await userEvent.keyboard(`{${mod}>}{Shift>}I{/Shift}{/${mod}}`)

  await expect.element(page.getByRole("heading", { name: "Command line" })).toBeVisible()
  await expect.element(page.getByText("/usr/local/bin/ivin")).toBeVisible()
  await expect.element(sections().getByRole("button", { name: "Command line" })).toHaveFocus()
})

const mountAgents = async () => {
  const server = await mountApp({
    otherHarnesses: [{ id: "opencode", runOptions: fakeRunOptions }],
  })
  await openSection("harnesses", "Agents")
  return server
}

const pickOption = async (select: string, option: string) => {
  await page.getByRole("combobox", { name: select }).click()
  await page.getByRole("option", { name: option }).click()
}

test("Agents sets the agent and the run options of a new session in the settings, and resets them to the agent's own", async () => {
  const server = await mountAgents()

  await pickOption("New sessions run on", "OpenCode")
  await vi.waitFor(() => expect(server.userSettings().agents.defaultHarness).toBe("opencode"))

  await page.getByRole("button", { name: "Claude run options" }).click()
  await page.getByTestId("run-option-model-opus").click()
  await vi.waitFor(() => expect(server.userSettings().claude.model).toBe("opus"))
  await expect.element(page.getByText("Sonnet 5.5 (default)")).toBeVisible()

  await page.getByTestId("run-option-model-sonnet").click()
  await vi.waitFor(() => expect(server.userSettings().claude.model).toBeNull())
  await page.getByTestId("run-option-effort-low").click()
  await vi.waitFor(() => expect(server.userSettings().claude.effort).toBe("low"))
  await userEvent.keyboard("{Escape}")

  await page.getByRole("button", { name: "Use Claude's defaults" }).click()
  await vi.waitFor(() => expect(server.userSettings().claude.effort).toBeNull())
})

test("Agents for one project saves its own agent apart from the settings, and Reset gives it back the settings'", async () => {
  const server = await mountAgents()

  await pickOption("Applies to", "ivin")
  await expect
    .element(page.getByRole("combobox", { name: "New sessions run on" }))
    .toHaveTextContent("Claude")
  await pickOption("New sessions run on", "OpenCode")

  await vi.waitFor(() => expect(server.projectDefaults.get("/dev/ivin")?.harness).toBe("opencode"))
  await expect.element(page.getByText("Set for ivin")).toBeVisible()
  expect(server.userSettings().agents.defaultHarness).toBe("claude")

  await page.getByRole("button", { name: "Reset" }).click()
  await vi.waitFor(() => expect(server.projectDefaults.get("/dev/ivin")?.harness).toBeNull())
})

test("Agents shows a loading state while an agent's models are still loading instead of saying it is not installed", async () => {
  const server = await mountApp({
    otherHarnesses: [{ id: "opencode", runOptions: fakeRunOptions }],
  })
  const getOptions = server.holdNextCall("server.getRunOptions")
  await openSection("harnesses", "Agents")

  const row = page.getByTestId("agent-defaults-claude")
  await expect.element(row.getByText("Loading models…")).toBeVisible()
  await expect.element(row.getByText("Claude is not installed.")).not.toBeInTheDocument()

  getOptions.release()
  await expect.element(row.getByRole("button", { name: "Claude run options" })).toBeVisible()
})

const outdatedClaude: HarnessVersion = {
  harness: "claude",
  installed: "2.1.300",
  available: "2.1.354",
  updating: false,
  failure: null,
}

test("Update in Agents updates an agent, and a failure stays with the offer", async () => {
  const server = await mountAgents()
  server.setHarnessVersions([outdatedClaude])

  const row = page.getByTestId("agent-defaults-claude")
  await expect.element(row.getByText("Claude 2.1.354 is available.")).toBeVisible()

  await row.getByRole("button", { name: "Update Claude" }).click()
  await vi.waitFor(() => expect(server.updatedHarnesses).toEqual(["claude"]))

  server.setHarnessVersions([{ ...outdatedClaude, updating: true }])
  await expect.element(row.getByText("Updating Claude…")).toBeVisible()
  await expect.element(row.getByRole("button", { name: "Update Claude" })).not.toBeInTheDocument()

  server.setHarnessVersions([{ ...outdatedClaude, failure: "update" }])
  await expect.element(row.getByText(/Claude was not updated/)).toBeVisible()
  await expect.element(row.getByRole("button", { name: "Update Claude" })).toBeVisible()
})

test("Check for updates in Agents says when every agent is up to date", async () => {
  const server = await mountAgents()
  server.harnessChecks.answer = [{ ...outdatedClaude, installed: "2.1.354", available: null }]

  await page.getByRole("button", { name: "Check for updates" }).click()

  await expect.element(page.getByText("Your agents are up to date.")).toBeVisible()
  expect(server.harnessChecks.count).toBe(1)
})

const variablesOfClaude = () => page.getByRole("button", { name: /^Environment variables/ }).first()

test("an agent's variables are added, changed and removed with the keyboard alone", async () => {
  const server = await mountAgents()
  const env = () => server.userSettings().claude.env
  const toggle = variablesOfClaude()
  await expect.poll(() => toggle.element().textContent).toContain("No env vars")
  ;(toggle.element() as HTMLElement).focus()
  await userEvent.keyboard("{Enter}")
  const add = page.getByRole("button", { name: "Add a variable" })
  await expect.element(add).toBeEnabled()

  await userEvent.tab()
  await expect.element(add).toHaveFocus()
  await userEvent.keyboard("{Enter}")
  await expect.element(page.getByRole("textbox", { name: "Name" })).toHaveFocus()
  await userEvent.keyboard("FIRST")
  await userEvent.tab()
  await userEvent.keyboard("1{Enter}")
  await vi.waitFor(() => expect(env()).toEqual({ FIRST: "1" }))

  const line = page.getByRole("button", { name: "Edit FIRST: 1" })
  await expect.element(line).toHaveFocus()
  await userEvent.keyboard("{Enter}")
  await expect.element(page.getByRole("textbox", { name: "Name" })).toHaveFocus()
  await userEvent.tab()
  await userEvent.keyboard("2{Enter}")
  await vi.waitFor(() => expect(Object.keys(env())).toEqual(["FIRST"]))
  expect(env()["FIRST"]).toContain("2")

  await expect.element(page.getByRole("button", { name: /^Edit FIRST/ })).toHaveFocus()
  await userEvent.tab()
  await userEvent.keyboard("{Enter}")
  await vi.waitFor(() => expect(env()).toEqual({}))
  await expect.element(add).toHaveFocus()
})

test("a refused or duplicate name shows next to the variable, keeps what was typed and saves nothing", async () => {
  const server = await mountAgents()
  server.setUserSettings({
    settings: { ...defaultSettings, claude: { ...defaultSettings.claude, env: { TAKEN: "1" } } },
    problem: null,
  })
  await expect.poll(() => variablesOfClaude().element().textContent).toContain("1 env var")
  await variablesOfClaude().click()
  await page.getByRole("button", { name: "Add a variable" }).click()
  const name = page.getByRole("textbox", { name: "Name" })

  await name.fill("PATH")
  await userEvent.keyboard("{Enter}")
  await expect.element(page.getByText(/^PATH is reserved by ivin/)).toBeVisible()
  await name.fill("TAKEN")
  await expect.element(page.getByText("TAKEN is already in the list.")).toBeVisible()

  await variablesOfClaude().click()
  await variablesOfClaude().click()
  await expect.element(name).toHaveValue("TAKEN")
  expect(server.userSettings().claude.env).toEqual({ TAKEN: "1" })
})

test("a variable removed from the file while it is edited keeps what was typed, and Done adds it back", async () => {
  const server = await mountAgents()
  const withVariables = (env: Record<string, string>) =>
    server.setUserSettings({
      settings: { ...defaultSettings, claude: { ...defaultSettings.claude, env } },
      problem: null,
    })
  withVariables({ EDITED: "old", OTHER: "1" })
  await variablesOfClaude().click()
  await page.getByRole("button", { name: "Edit EDITED: old" }).click()
  await page.getByRole("textbox", { name: "Value" }).fill("typed")

  withVariables({})
  await expect.element(page.getByRole("button", { name: "Edit OTHER: 1" })).not.toBeInTheDocument()
  await expect.element(page.getByRole("textbox", { name: "Value" })).toHaveValue("typed")

  await page.getByRole("button", { name: "Done" }).click()
  await vi.waitFor(() => expect(server.userSettings().claude.env).toEqual({ EDITED: "typed" }))
})

test("a failed save of the variables shows its message, keeps them, and Retry saves them", async () => {
  const server = await mountAgents()
  await variablesOfClaude().click()
  await page.getByRole("button", { name: "Add a variable" }).click()
  await page.getByRole("textbox", { name: "Name" }).fill("KEPT")
  server.failNextCall("setting.set")
  await userEvent.keyboard("{Enter}")

  await expect.element(page.getByText("The setting was not saved.")).toBeVisible()
  await expect.element(page.getByRole("button", { name: "Edit KEPT: empty" })).toBeVisible()
  expect(server.userSettings().claude.env).toEqual({})

  await page.getByRole("button", { name: "Retry" }).click()
  await vi.waitFor(() => expect(server.userSettings().claude.env).toEqual({ KEPT: "" }))
  await expect.element(page.getByText("The setting was not saved.")).not.toBeInTheDocument()
})

test("the models are asked for again once the agent's variables change", async () => {
  const server = await mountAgents()
  await expect.element(page.getByRole("button", { name: "Claude run options" })).toBeVisible()
  const asked = () => server.callsOf("server.getRunOptions")
  const before = asked()

  server.setUserSettings({
    settings: { ...defaultSettings, claude: { ...defaultSettings.claude, env: { A: "1" } } },
    problem: null,
  })

  await vi.waitFor(() => expect(asked()).toBe(before + 1))
})
