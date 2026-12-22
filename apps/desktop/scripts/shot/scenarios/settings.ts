import { mkdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { type Scenario, type Shot, openProject, openSettings } from "../app.ts"

const writeUserPlugin = (home: string) => {
  const folder = join(home, "plugins", "release-notes")
  mkdirSync(join(folder, "src"), { recursive: true })
  writeFileSync(
    join(folder, "package.json"),
    JSON.stringify({
      name: "release-notes",
      ivin: {
        id: "release-notes",
        name: "Release notes",
        ui: "src/ui.tsx",
        permissions: { exec: ["gh"], fetch: ["api.github.com"] },
      },
    }),
  )
  writeFileSync(join(folder, "src/ui.tsx"), "export const activate = () => {}\n")
}

const run = async (shot: Shot) => {
  const { app, window, sidebar, shoot } = shot
  writeUserPlugin(await app.evaluate(() => process.env.IVIN_HOME!))
  await openProject(shot)
  const settingsSections = await openSettings(window)
  await shoot("settings")
  await window.getByRole("button", { name: "Back to sessions" }).hover()
  await window.getByText("Back to sessions (Esc)").waitFor()
  await shoot("settings-back-tooltip")
  await settingsSections.getByRole("button", { name: "Agents" }).click()
  const antigravity = window.getByText("Antigravity").first()
  await antigravity.waitFor()
  await antigravity.scrollIntoViewIfNeeded()
  await shoot("settings-agents")
  const variables = window.getByRole("button", { name: /^Environment variables/ }).first()
  await variables.click()
  const addVariable = async (name: string, value: string) => {
    await window.getByRole("button", { name: "Add a variable" }).click()
    await window.keyboard.type(name)
    await window.keyboard.press("Tab")
    await window.keyboard.type(value)
    await window.keyboard.press("Enter")
    await window.getByRole("button", { name: `Edit ${name}: ${value}` }).waitFor()
  }
  await addVariable("CLAUDE_CODE_ENABLE_TODO_TOOLS", "1")
  await addVariable("ANTHROPIC_BASE_URL", `https://gateway.example.com/${"team/".repeat(20)}`)
  await variables.scrollIntoViewIfNeeded()
  await shoot("settings-agents-variables")
  await window.getByRole("button", { name: "Add a variable" }).click()
  await window.keyboard.type("PATH")
  await window.keyboard.press("Enter")
  await window.getByText(/^ivin sets PATH itself/).waitFor()
  await shoot("settings-agents-variables-refused")
  await window.keyboard.press("Escape")
  await variables.click()
  await shoot("settings-agents-variables-folded")
  await settingsSections.getByRole("button", { name: "Appearance" }).click()
  const colorScheme = window.getByRole("combobox", { name: "Light or dark" })
  const pickColorScheme = async (name: string) => {
    await colorScheme.click()
    await window.getByRole("option", { name, exact: true }).click()
    await window.waitForFunction(
      (dark) => matchMedia("(prefers-color-scheme: dark)").matches === dark,
      name === "Dark",
    )
  }
  // Playwright emulates a light scheme, which would hide the one the setting gives the window.
  await window.emulateMedia({ colorScheme: null })
  await pickColorScheme("Light")
  await shoot("settings-appearance-light")
  await pickColorScheme("Dark")
  await shoot("settings-appearance-dark")
  await colorScheme.click()
  await window.getByRole("option", { name: "System", exact: true }).click()
  await window.emulateMedia({ colorScheme: "light" })
  await settingsSections.getByRole("button", { name: "Installed" }).click()
  await window.getByText(/^Plugins · /).waitFor()
  await shoot("settings-installed")
  const filesRow = window
    .getByRole("table")
    .getByRole("row")
    .filter({ hasText: /^Files/ })
  // A click on the Runs cell, away from the name, checks that the whole row opens it.
  await filesRow.scrollIntoViewIfNeeded()
  const runsCell = await filesRow.getByRole("cell").nth(2).boundingBox()
  if (runsCell === null) throw new Error("the Files row has no Runs cell on screen")
  await window.mouse.click(runsCell.x + runsCell.width / 2, runsCell.y + runsCell.height / 2)
  await filesRow.getByRole("button", { expanded: true }).waitFor()
  await window
    .getByRole("table")
    .getByRole("row")
    .filter({ hasText: /^Changes/ })
    .hover()
  await shoot("settings-installed-row-open")
  await filesRow.getByRole("button", { expanded: true }).click()
  await window
    .getByRole("table")
    .getByRole("button", { name: "Release notes", exact: true })
    .click()
  await window.getByRole("button", { name: "Open in ivin: Release notes" }).waitFor()
  await shoot("settings-installed-user-plugin")
  await window.getByRole("button", { name: "Projects of Release notes: All projects" }).click()
  await window.getByRole("checkbox", { name: "All projects" }).waitFor()
  await shoot("settings-installed-projects")
  await window.keyboard.press("Escape")
  await window.getByRole("switch", { name: "Changes on" }).click()
  await window
    .getByRole("table")
    .getByRole("row")
    .filter({ hasText: /^Changes/ })
    .getByText("–")
    .waitFor()
  await shoot("settings-installed-off")
  await window.getByRole("switch", { name: "Changes on" }).click()
  await settingsSections.getByRole("button", { name: "Command line" }).click()
  await window.getByRole("heading", { name: "Command line" }).waitFor()
  await shoot("settings-command-line")
  await settingsSections.getByRole("button", { name: "Sessions", exact: true }).click()
  await window.getByText("New tab opens").waitFor()
  await shoot("settings-tabs")
  await settingsSections.getByRole("button", { name: "Keybindings" }).click()
  const sidebarRow = window
    .getByRole("listitem")
    .filter({ has: window.getByText("Toggle sidebar", { exact: true }) })
  await sidebarRow.waitFor()
  await shoot("settings-keybindings")
  const recordMod = process.platform === "darwin" ? "Meta" : "Control"
  await sidebarRow.getByRole("button", { name: "Add a key" }).click()
  await window.keyboard.down(recordMod)
  await window.keyboard.down("Shift")
  await shoot("settings-keybindings-held")
  await window.keyboard.up("Shift")
  await window.keyboard.press("t")
  await window.keyboard.up(recordMod)
  await sidebarRow.getByRole("button", { name: "Replace" }).waitFor()
  await sidebarRow.hover()
  await shoot("settings-keybindings-conflict")
  await sidebarRow.getByRole("button", { name: "Cancel" }).click()
  await settingsSections.getByRole("button", { name: "Browser" }).click()
  const addRule = async (pattern: string) => {
    await window.getByRole("button", { name: /^Add a rule/ }).click()
    await window.keyboard.type(pattern)
    await window.keyboard.press("Enter")
    await window.getByRole("button", { name: "Done" }).waitFor({ state: "detached" })
  }
  await addRule("^https://(www\\.)?figma\\.com/")
  await addRule("^https://(.*\\.)?zoom\\.us/(j|wc/")
  await addRule("^https://github\\.com/acme/")
  await window
    .getByRole("textbox", { name: "Try an address" })
    .fill("https://github.com/acme/api/pull/12")
  await window.getByRole("button", { name: /^Edit rule 1/ }).hover()
  await shoot("settings-link-rules")
  await window.getByRole("button", { name: /^Edit rule 2/ }).click()
  await shoot("settings-link-rules-edit")
  await window.keyboard.press("Escape")
  await settingsSections.getByRole("button", { name: "Files" }).first().click()
  await window.getByRole("switch", { name: "Show folder icons" }).click()
  await shoot("settings-files")
  await window.getByRole("button", { name: "Back to sessions" }).click()
  await sidebar.getByRole("tab", { name: "Files" }).click()
  await sidebar.getByRole("treeitem", { name: "src", exact: true }).click()
  await sidebar.getByRole("treeitem", { name: "orders", exact: true }).click()
  await sidebar.getByRole("treeitem", { name: "list.tsx", exact: true }).waitFor()
  await shoot("files-tab-no-folder-icons")
}

export const settings: Scenario = { name: "settings", run }
