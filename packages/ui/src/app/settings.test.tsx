import { RegistryContext, RegistryProvider } from "@effect/atom-react"
import { builtinPlugins } from "../core/test-builtin-plugins.ts"
import { useContext, useEffect } from "react"
import type { AtomRegistry } from "effect/reactivity"
import { ShellCommandNotOurs, ShellFoldersRefused } from "@ivin/contracts/cli"
import { defaultSettings, type PluginSetting } from "@ivin/contracts/setting"
import { DateTime } from "effect"
import { afterEach, expect, test, vi } from "vitest"
import { page, userEvent } from "vitest/browser"
import { render } from "vitest-browser-react"
import { contributionsAtom } from "../modules/plugin/atoms/contributions.ts"
import {
  settingsPageOpenAtom,
  settingsSectionAtom,
} from "../modules/setting/atoms/settings-page.ts"
import { makeFakeServer } from "../core/fake-server-client.ts"
import { fakeRunOptions } from "../core/fake-server/run-options.ts"
import { serverClientLayerAtom } from "../core/server-client.ts"
import { AppState, untilKeybindings } from "../core/test-app-state.tsx"
import { App } from "./app.tsx"

const mod = navigator.platform.includes("Mac") ? "Meta" : "Control"
const stopAgent = () => page.getByRole("switch", { name: "Stop the agent when its tab closes" })
const removeWorktree = () => page.getByRole("switch", { name: "Remove merged worktrees" })
const idleLimit = () => page.getByRole("textbox", { name: "Stop an idle agent after" })
const sections = () => page.getByRole("navigation", { name: "Settings sections" })

let registryOfApp: AtomRegistry.AtomRegistry
function CaptureRegistry() {
  const registry = useContext(RegistryContext)
  useEffect(() => {
    registryOfApp = registry
  }, [registry])
  return null
}

const mountApp = async (
  options: Pick<NonNullable<Parameters<typeof makeFakeServer>[0]>, "otherHarnesses"> = {},
) => {
  const server = makeFakeServer({
    project: { path: "/dev/ivin", name: "ivin", lastOpenedAt: DateTime.makeUnsafe(0) },
    ...options,
  })
  await page.viewport(1280, 800)
  await render(
    <RegistryProvider initialValues={[[serverClientLayerAtom, server.layer]]}>
      <CaptureRegistry />
      <AppState />
      <App plugins={builtinPlugins} />
    </RegistryProvider>,
  )
  await expect.element(page.getByTestId("project-name")).toHaveTextContent("ivin")
  return server
}

const showSection = (key: string) => {
  registryOfApp.set(settingsSectionAtom, key)
  registryOfApp.set(settingsPageOpenAtom, true)
}
const openSection = async (key: string, title: string) => {
  showSection(key)
  await expect.element(page.getByRole("heading", { name: title })).toBeVisible()
}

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
  ;(removeWorktree().element() as HTMLElement).focus()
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

const prsSettings: PluginSetting[] = [
  {
    pluginId: "prs",
    pluginName: "Session PRs",
    key: "foldThreshold",
    type: "number",
    default: 2,
    title: "Fold after",
    description: "Pull requests listed before the rest fold.",
    value: 2,
    ignored: false,
  },
  {
    pluginId: "prs",
    pluginName: "Session PRs",
    key: "compact",
    type: "boolean",
    default: false,
    title: "Compact rows",
    description: "Tighter rows.",
    value: true,
    ignored: false,
  },
  {
    pluginId: "prs",
    pluginName: "Session PRs",
    key: "label",
    type: "string",
    default: "PR",
    title: "Label",
    description: "The word before a number.",
    value: "PR",
    ignored: true,
  },
  {
    pluginId: "prs",
    pluginName: "Session PRs",
    key: "layout",
    type: "string",
    default: "rail",
    values: ["rail", "strip"],
    title: "Layout",
    description: "How rows sit.",
    value: "rail",
    ignored: false,
  },
]

test("a plugin's settings show in a section built from its manifest, and a change is written", async () => {
  const server = await mountApp()
  server.setUserSettings({ settings: defaultSettings, problem: null, pluginSettings: prsSettings })
  await openSection("plugin:prs", "Session PRs")

  await expect.element(page.getByRole("heading", { name: "Session PRs" })).toBeVisible()
  await expect.element(page.getByText("Pull requests listed before the rest fold.")).toBeVisible()
  await expect.element(page.getByRole("textbox", { name: "Fold after" })).toHaveValue("2")
  await expect.element(page.getByRole("switch", { name: "Compact rows" })).toBeChecked()
  await expect.element(page.getByText("prs.foldThreshold")).toBeVisible()

  await userEvent.click(page.getByRole("switch", { name: "Compact rows" }))
  await expect.element(page.getByRole("switch", { name: "Compact rows" })).not.toBeChecked()

  const fold = page.getByRole("textbox", { name: "Fold after" })
  await userEvent.clear(fold)
  await userEvent.type(fold, "5{Enter}")
  await expect.element(fold).toHaveValue("5")
  await userEvent.clear(fold)
  await userEvent.type(fold, "many")
  await expect.element(page.getByText("Enter a number.")).toBeVisible()
})

test("a plugin setting whose value in the file is the wrong type says its default is used", async () => {
  const server = await mountApp()
  server.setUserSettings({ settings: defaultSettings, problem: null, pluginSettings: prsSettings })
  await openSection("plugin:prs", "Session PRs")

  await expect
    .element(
      page.getByText(
        "prs.label in ~/.ivin/settings.json takes a string. Its default is used until you fix it.",
      ),
    )
    .toBeVisible()
  await expect.element(page.getByText(/prs.layout in ~\/.ivin/)).not.toBeInTheDocument()
})

test("a plugin's own settings.section replaces the generated one", async () => {
  const server = await mountApp()
  const registry = registryOfApp
  server.setUserSettings({ settings: defaultSettings, problem: null, pluginSettings: prsSettings })
  registry.set(contributionsAtom, [
    ...registry.get(contributionsAtom),
    {
      id: "prs/settings",
      pluginId: "prs",
      slot: "settings.section",
      component: () => <p>Custom PR settings</p>,
      order: 0,
      replaces: undefined,
      tool: undefined,
      title: undefined,
      description: undefined,
      badge: undefined,
      icon: undefined,
      command: undefined,
    },
  ])
  showSection("plugin:prs")

  await expect.element(page.getByText("Custom PR settings")).toBeVisible()
  await expect.element(page.getByRole("textbox", { name: "Fold after" })).not.toBeInTheDocument()
})

const DAY = 86_400_000
const daysField = () => page.getByRole("textbox", { name: "Delete images older than" })

const openImages = async () => {
  const server = await mountApp()
  server.seedStoredImages([
    { id: "old", sessionId: "s-old", bytes: 2.5 * 1024 * 1024, sentAt: Date.now() - 40 * DAY },
    {
      id: "new",
      sessionId: "s-new",
      bytes: Math.round(1.2 * 1024 * 1024),
      sentAt: Date.now() - 2 * DAY,
    },
  ])
  await openSection("storage", "Storage")
  return server
}

test("the Storage section shows the space the sent images take; deleting the images older than N days asks first with the space it frees, then shows the new size", async () => {
  await openImages()
  await expect.element(page.getByText("3.7 MB")).toBeVisible()
  await expect.element(page.getByText("2 images")).toBeVisible()
  await expect.element(page.getByText("1 image · 2.5 MB")).toBeVisible()

  await page.getByRole("button", { name: "Delete…", exact: true }).click()
  const dialog = page.getByRole("dialog")
  await expect
    .element(dialog.getByRole("heading"))
    .toHaveTextContent("Delete 1 image sent more than 30 days ago?")
  await expect.element(dialog.getByText(/This frees 2\.5 MB\./)).toBeVisible()
  await dialog.getByRole("button", { name: "Delete images" }).click()

  await expect.element(page.getByText("1.2 MB")).toBeVisible()
  await expect.element(page.getByText("No image is older than 30 days.")).toBeVisible()
  await expect.element(page.getByRole("button", { name: "Delete…", exact: true })).toBeDisabled()
})

test("a smaller number of days takes more images, Cancel deletes nothing, and a number of days that is not a whole number of 1 or more is refused next to the field", async () => {
  await openImages()

  await daysField().fill("1")
  // The inactive sessions' row below shows the same two images.
  await expect.element(page.getByText("2 images · 3.7 MB").first()).toBeVisible()
  await page.getByRole("button", { name: "Delete…", exact: true }).click()
  await expect
    .element(page.getByRole("dialog").getByRole("heading"))
    .toHaveTextContent("Delete 2 images sent more than 1 day ago?")
  await page.getByRole("button", { name: "Cancel" }).click()

  await expect.element(page.getByRole("dialog")).not.toBeInTheDocument()
  await expect.element(page.getByText("3.7 MB", { exact: true })).toBeVisible()

  await daysField().fill("0")
  await expect.element(page.getByText("Enter a whole number of days, 1 or more.")).toBeVisible()
  await expect.element(page.getByRole("button", { name: "Delete…", exact: true })).toBeDisabled()
})

test("Delete all asks first with the space it frees, then says no image is stored", async () => {
  await openImages()

  await page.getByRole("button", { name: "Delete all…" }).click()
  const dialog = page.getByRole("dialog")
  await expect.element(dialog.getByRole("heading")).toHaveTextContent("Delete all 2 images?")
  await expect.element(dialog.getByText(/This frees 3\.7 MB\./)).toBeVisible()
  await dialog.getByRole("button", { name: "Delete all images" }).click()

  await expect.element(page.getByText("No image is stored.")).toBeVisible()
  await expect.element(page.getByRole("button", { name: "Delete all…" })).toBeDisabled()
})

test("a delete that fails says so under its row, and Retry deletes", async () => {
  const server = await openImages()
  server.failNextCall("transcript.deleteImages")

  await page.getByRole("button", { name: "Delete all…" }).click()
  await page.getByRole("dialog").getByRole("button", { name: "Delete all images" }).click()

  await expect.element(page.getByText("The images could not be deleted. Try again.")).toBeVisible()
  await page.getByRole("button", { name: "Retry" }).click()
  await expect.element(page.getByText("No image is stored.")).toBeVisible()
})

test("deleting the images of inactive sessions asks first with the space it frees, then shows the new size", async () => {
  await openImages()
  await expect.element(page.getByText("2 images · 3.7 MB")).toBeVisible()

  await page.getByRole("button", { name: "Delete the images of inactive sessions…" }).click()
  const dialog = page.getByRole("dialog")
  await expect
    .element(dialog.getByRole("heading"))
    .toHaveTextContent("Delete 2 images of inactive sessions?")
  await expect.element(dialog.getByText(/This frees 3\.7 MB\./)).toBeVisible()
  await dialog.getByRole("button", { name: "Delete images" }).click()

  await expect.element(page.getByText("No inactive session has an image.")).toBeVisible()
  await expect.element(page.getByText("No image is stored.")).toBeVisible()
})

test("the sections are listed in an App group, then a Plugins group", async () => {
  await mountApp()
  await openSection("sessions", "Sessions")

  const names = (group: string) =>
    sections()
      .getByRole("list", { name: group })
      .getByRole("button")
      .elements()
      .map((button) => button.textContent)
  expect(names("App")).toEqual([
    "Sessions",
    "Agents",
    "Appearance",
    "Files",
    "Views",
    "Keybindings",
    "Storage",
    "Updates",
    "Command line",
  ])
  expect(names("Plugins")).toEqual(["Installed", "Trust", "github"])
})

test("Installed puts a plugin that failed first, with its log, and the running ones in a table", async () => {
  const server = await mountApp()
  server.pluginStatuses.push(
    { id: "files", name: "Files", source: "builtin", ui: "active", server: "active" },
    { id: "release-notes", name: "Release notes", source: "user", ui: "active", server: "none" },
    { id: "my-linter", name: "my-linter", source: "user", ui: "none", server: "failed" },
  )
  server.pluginFailures.push({ id: "my-linter", reason: "Cannot find module 'eslint'" })
  await openSection("installed", "Installed")

  await expect.element(page.getByText("Needs you · 1")).toBeVisible()
  await expect.element(page.getByText("Plugins · 2")).toBeVisible()
  await expect.element(sections().getByRole("img", { name: "A plugin failed" })).toBeVisible()
  const rows = page.getByRole("row").elements()
  expect(rows.map((row) => row.textContent)).toEqual([
    "PluginFromRunsProjectsOn",
    "Release notesUserUIAll projects",
    "FilesBuilt-inUI + serverAll projects",
  ])

  await page.getByRole("button", { name: "Show the log of my-linter" }).click()
  await expect.element(page.getByText("Cannot find module 'eslint'")).toBeVisible()

  await page.getByRole("button", { name: "Release notes" }).click()
  await expect.element(page.getByText("It has no settings.")).toBeVisible()
})

test("Installed turns a plugin off with its switch and picks the projects it runs in", async () => {
  const server = await mountApp()
  server.pluginStatuses.push(
    { id: "review", name: "Review", source: "user", ui: "active", server: "none" },
    {
      id: "muted",
      name: "Muted",
      source: "user",
      ui: "disabled",
      server: "disabled",
      off: true,
    },
    { id: "lint", name: "Lint", source: "user", ui: "active", server: "none" },
    { id: "notes", name: "Notes", source: "project", ui: "none", server: "active" },
  )
  server.pluginsOnlyIn.push(
    { id: "lint", projects: ["/p/api"] },
    { id: "notes", projects: ["/dev/ivin"] },
  )
  server.publishPluginsOnlyIn()
  await openSection("installed", "Installed")

  await expect.element(page.getByText("Needs you")).not.toBeInTheDocument()
  await expect.element(page.getByRole("switch", { name: "Muted on" })).not.toBeChecked()
  await page.getByRole("switch", { name: "Review on" }).click()
  await page.getByRole("switch", { name: "Muted on" }).click()

  await page.getByRole("button", { name: "Projects of Review: All projects" }).click()
  await page.getByRole("checkbox", { name: "ivin" }).click()
  await userEvent.keyboard("{Escape}")
  // A picked project that is not open is still listed, by its folder name.
  await page.getByRole("button", { name: "Projects of Lint: api" }).click()
  await page.getByRole("checkbox", { name: "ivin" }).click()
  await page.getByRole("checkbox", { name: "All projects" }).click()
  await userEvent.keyboard("{Escape}")
  expect(server.pluginSwitches).toEqual([
    { id: "review", enabled: false },
    { id: "muted", enabled: true },
    { id: "review", enabled: false, project: "/dev/ivin" },
    { id: "lint", enabled: true, project: "/dev/ivin" },
    { id: "lint", enabled: true },
  ])

  await page.getByRole("button", { name: "Projects of Notes: ivin" }).click()
  await expect
    .element(page.getByText("Plugin owned by the ivin project. Only available in it."))
    .toBeVisible()
  await expect.element(page.getByRole("checkbox", { name: "ivin" })).toBeDisabled()
})

test("Installed shows a user plugin's folder in the platform's file manager", async () => {
  const showInFolder = vi.fn(() => Promise.resolve(null))
  vi.stubGlobal("ivin", { platform: "darwin", showInFolder })
  try {
    const server = await mountApp()
    server.pluginStatuses.push(
      { id: "files", name: "Files", source: "builtin", ui: "active", server: "active" },
      {
        id: "release-notes",
        name: "Release notes",
        source: "user",
        ui: "active",
        server: "none",
        folder: "/Users/me/.ivin/plugins/release-notes",
      },
    )
    await openSection("installed", "Installed")

    await page.getByRole("table").getByRole("button", { name: "Files" }).click()
    await expect
      .element(page.getByRole("button", { name: "Show in Finder" }))
      .not.toBeInTheDocument()
    await page.getByRole("button", { name: "Release notes" }).click()
    await page.getByRole("button", { name: "Show in Finder: Release notes" }).click()
    expect(showInFolder).toHaveBeenCalledWith("/Users/me/.ivin/plugins/release-notes")
  } finally {
    vi.unstubAllGlobals()
  }
})

test("Installed opens a user plugin's folder as a project and closes the settings", async () => {
  const server = await mountApp()
  server.pluginStatuses.push({
    id: "release-notes",
    name: "Release notes",
    source: "user",
    ui: "active",
    server: "none",
    folder: "/Users/me/.ivin/plugins/release-notes",
  })
  await openSection("installed", "Installed")

  await page.getByRole("button", { name: "Release notes" }).click()
  await page.getByRole("button", { name: "Open in ivin: Release notes" }).click()
  await expect.element(page.getByRole("heading", { name: "Installed" })).not.toBeInTheDocument()
  await expect.element(page.getByTestId("project-name")).toHaveTextContent("release-notes")
})

test("Installed lists what a user plugin's manifest lets it do", async () => {
  const server = await mountApp()
  server.pluginStatuses.push({
    id: "deployer",
    name: "Deployer",
    source: "user",
    ui: "active",
    server: "active",
    group: "shared",
    permissions: { harness: [], exec: ["*"], fetch: ["api.example.com"], sessions: ["send"] },
  })
  await openSection("installed", "Installed")

  await page.getByRole("button", { name: "Deployer" }).click()
  const permissions = page.getByRole("listitem").filter({ hasText: /^(exec|fetch|sessions)/ })
  expect(permissions.elements().map((item) => item.textContent)).toEqual([
    "exec*",
    "fetchapi.example.com",
    "sessionssend",
  ])
})

test("Installed says so when no plugin is installed, and the sections show no failure mark", async () => {
  await mountApp()
  await openSection("installed", "Installed")
  await expect.element(page.getByText("No plugin is installed.")).toBeVisible()
  await expect
    .element(sections().getByRole("img", { name: "A plugin failed" }))
    .not.toBeInTheDocument()
})

const linkRules = (value: PluginSetting["value"]): PluginSetting => ({
  pluginId: "links",
  pluginName: "Links",
  key: "rules",
  type: "list",
  items: [
    {
      key: "pattern",
      type: "string",
      title: "Pattern",
      format: "regex",
      tryLabel: "Try an address",
    },
    { key: "openIn", type: "string", title: "Open in", values: ["ivin", "Default browser"] },
  ],
  itemName: "rule",
  default: [],
  title: "Rules by address",
  description: "Where links open.",
  value,
  ignored: false,
})

const ruleNames = () =>
  page
    .getByRole("button", { name: /^Edit rule/ })
    .all()
    .map((rule) => rule.element().getAttribute("aria-label") ?? "")

test("a list setting is edited, reordered and tried with the keyboard only, and each change is written", async () => {
  const server = await mountApp()
  server.setUserSettings({
    settings: defaultSettings,
    problem: null,
    pluginSettings: [linkRules([{ pattern: "figma", openIn: "Default browser" }])],
  })
  await openSection("plugin:links", "Links")

  await userEvent.click(page.getByRole("button", { name: "Add a rule" }))
  await expect.element(page.getByRole("textbox", { name: "Rule 2, Pattern" })).toHaveFocus()
  await userEvent.keyboard("github{Enter}")
  await expect
    .element(page.getByRole("button", { name: "Edit rule 2: github, ivin" }))
    .toHaveFocus()

  await userEvent.keyboard("{Alt>}{ArrowUp}{/Alt}")
  await expect
    .poll(ruleNames)
    .toEqual(["Edit rule 1: github, ivin", "Edit rule 2: figma, Default browser"])
  await expect
    .element(page.getByRole("button", { name: "Edit rule 1: github, ivin" }))
    .toHaveFocus()

  await userEvent.fill(page.getByRole("textbox", { name: "Try an address" }), "https://figma.com")
  await expect.element(page.getByText("Rule 2 matches.")).toBeVisible()

  await userEvent.click(page.getByRole("button", { name: "Remove rule 1" }))
  await userEvent.click(page.getByRole("button", { name: "Remove rule 1" }))
  await expect.element(page.getByText("No rules yet.")).toBeVisible()
  await expect.element(page.getByRole("button", { name: "Add a rule" })).toHaveFocus()
})

test("a rule whose pattern is not a valid regex says why on its row, and Escape drops an edit", async () => {
  const server = await mountApp()
  server.setUserSettings({
    settings: defaultSettings,
    problem: null,
    pluginSettings: [linkRules([{ pattern: "(", openIn: "ivin" }])],
  })
  await openSection("plugin:links", "Links")

  await expect.element(page.getByText("Not a valid regex: unterminated group.")).toBeVisible()
  await userEvent.click(page.getByRole("button", { name: "Edit rule 1: (, ivin" }))
  await userEvent.keyboard("abc{Escape}")
  await expect.element(page.getByRole("button", { name: "Edit rule 1: (, ivin" })).toHaveFocus()
})

test("a list the file reports from an earlier save does not replace the one being saved, and a later edit of the file shows", async () => {
  const server = await mountApp()
  const figma = { pattern: "figma", openIn: "Default browser" }
  const state = (value: PluginSetting["value"], ignored = false) => ({
    settings: defaultSettings,
    problem: null,
    pluginSettings: [{ ...linkRules(value), ignored }],
  })
  server.setUserSettings(state([figma]))
  await openSection("plugin:links", "Links")

  const write = server.holdNextCall("setting.set")
  await userEvent.click(page.getByRole("button", { name: "Add a rule" }))
  await expect.element(page.getByRole("textbox", { name: "Rule 2, Pattern" })).toHaveFocus()
  await userEvent.keyboard("zoom{Enter}")
  await expect.poll(ruleNames).toHaveLength(2)
  // Flagged, so the page shows that this earlier state has landed.
  server.setUserSettings(state([], true))
  await expect.element(page.getByText(/^links\.rules in ~\/\.ivin/)).toBeVisible()
  await expect
    .poll(ruleNames)
    .toEqual(["Edit rule 1: figma, Default browser", "Edit rule 2: zoom, ivin"])

  write.release()
  await expect.element(page.getByText(/^links\.rules in ~\/\.ivin/)).not.toBeInTheDocument()
  server.setUserSettings(state([figma]))
  await expect.poll(ruleNames).toEqual(["Edit rule 1: figma, Default browser"])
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
