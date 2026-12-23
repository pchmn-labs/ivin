import { expect, test, vi } from "vitest"
import { page, userEvent } from "vitest/browser"
import { PluginNotInstalled, type ExternalPlugin, type PluginStatus } from "@ivin/contracts/plugin"
import { defaultSettings, type PluginSetting } from "@ivin/contracts/setting"
import { contributionsAtom } from "../modules/plugin/atoms/contributions.ts"
import {
  mountApp,
  openSection,
  registryOfApp,
  sections,
  showSection,
} from "./settings-test-helpers.tsx"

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

test("Installed puts a plugin that failed first, with its log, and folds the running ones by origin", async () => {
  const server = await mountApp()
  server.pluginStatuses.push(
    { id: "files", name: "Files", source: "builtin", ui: "active", server: "active" },
    { id: "release-notes", name: "Release notes", source: "user", ui: "active", server: "none" },
    { id: "my-linter", name: "my-linter", source: "user", ui: "none", server: "failed" },
  )
  server.pluginFailures.push({ id: "my-linter", reason: "Cannot find module 'eslint'" })
  await openSection("installed", "Installed")

  await expect.element(page.getByText("Needs you · 1")).toBeVisible()
  await expect.element(sections().getByRole("img", { name: "A plugin failed" })).toBeVisible()
  const lines = (group: string) =>
    page
      .getByRole("list", { name: group })
      .getByRole("listitem")
      .elements()
      .map((line) => line.textContent)
  expect(lines("Your plugins")).toEqual(["Release notesUIAll projects"])
  await expect
    .element(page.getByRole("button", { name: /^Plugins of your projects/ }))
    .not.toBeInTheDocument()
  await page.getByRole("button", { name: /^Built-in/ }).click()
  expect(lines("Built-in")).toEqual(["FilesUI + serverAll projects"])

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
  // Lint is picked for a closed project only.
  await page.getByRole("button", { name: "Projects of Lint: No open project" }).click()
  await expect.element(page.getByRole("checkbox", { name: "api" })).not.toBeInTheDocument()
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

  await page.getByRole("button", { name: /^Plugins of your projects/ }).click()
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

    await page.getByRole("button", { name: /^Built-in/ }).click()
    await page
      .getByRole("list", { name: "Built-in" })
      .getByRole("button", { name: "Files" })
      .click()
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
    permissions: {
      harness: [],
      exec: ["*"],
      fetch: ["api.example.com"],
      sessions: ["send"],
      methods: [],
    },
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

test("Installed still offers to add a plugin when none is installed, and the sections show no failure mark", async () => {
  await mountApp()
  await openSection("installed", "Installed")
  await expect.element(page.getByRole("button", { name: "Add a plugin from git" })).toBeVisible()
  await expect
    .element(sections().getByRole("img", { name: "A plugin failed" }))
    .not.toBeInTheDocument()
})

const linterSource = {
  url: "https://github.com/acme/ivin-plugins.git",
  path: "plugins/linter",
  ref: null,
  commit: "9f2c1d7e",
}

const linter = (state: ExternalPlugin["state"]): ExternalPlugin => ({
  id: "linter",
  name: "Linter",
  hash: "h1",
  state,
  permissions: { harness: [], exec: [], fetch: [], sessions: [], methods: [] },
  permissionsChanged: false,
  hasServer: false,
  source: linterSource,
  files: [],
  diff: "",
})

const linterStatus: PluginStatus = {
  id: "linter",
  name: "Linter",
  source: "external",
  ui: "active",
  server: "none",
  installedFrom: linterSource,
}

test("a plugin is installed from git with the keyboard alone, and a failed install keeps what was typed", async () => {
  const server = await mountApp()
  server.pluginInstallAnswers.push(
    new PluginNotInstalled({
      problem: "notFetched",
      reason: "git clone failed",
      gitOutput: "fatal: repository not found",
    }),
    linter("new"),
  )
  await openSection("installed", "Installed")
  const add = page.getByRole("button", { name: "Add a plugin from git" })
  const url = page.getByRole("textbox", { name: "Git URL" })

  await add.click()
  await expect.element(url).toHaveFocus()
  await userEvent.keyboard("{Escape}")
  await expect.element(add).toHaveFocus()

  await userEvent.keyboard("{Enter}")
  await expect.element(url).toHaveFocus()
  await userEvent.keyboard("{Enter}")
  await expect.element(page.getByText(/^Enter a git URL/)).toBeVisible()
  expect(server.pluginInstalls).toEqual([])

  await userEvent.keyboard(linterSource.url)
  await userEvent.tab()
  await userEvent.keyboard("plugins/linter{Enter}")
  await expect.element(page.getByText("fatal: repository not found")).toBeVisible()
  await expect.element(url).toHaveValue(linterSource.url)

  await userEvent.keyboard("{Enter}")
  await expect.element(url).not.toBeInTheDocument()
  expect(server.pluginInstalls).toEqual([
    { url: linterSource.url, path: "plugins/linter" },
    { url: linterSource.url, path: "plugins/linter" },
  ])
  await expect.element(page.getByText("Needs you · 1")).toBeVisible()
  expect(server.externalTrusts).toEqual([])
  await expect.element(page.getByRole("button", { name: /^Review.*Linter/ })).toHaveFocus()
  await page.getByRole("button", { name: "Trust this version of Linter" }).click()
  await vi.waitFor(() => expect(server.externalTrusts).toEqual([{ id: "linter", hash: "h1" }]))
})

test("a GitHub folder address typed by hand is read once Install is asked", async () => {
  const server = await mountApp()
  server.pluginInstallAnswers.push(linter("new"))
  await openSection("installed", "Installed")
  await page.getByRole("button", { name: "Add a plugin from git" }).click()
  await expect.element(page.getByRole("textbox", { name: "Git URL" })).toHaveFocus()
  await userEvent.keyboard("https://github.com/acme/ivin-plugins/tree/main/plugins/linter{Enter}")
  await vi.waitFor(() =>
    expect(server.pluginInstalls).toEqual([
      { url: linterSource.url, path: "plugins/linter", ref: "main" },
    ]),
  )
})

test("an update goes on while its line is folded, and shows there that it failed", async () => {
  const server = await mountApp()
  server.externalPlugins.push(linter("trusted"))
  server.pluginStatuses.push(linterStatus)
  server.pluginUpdateAnswers.push(
    new PluginNotInstalled({ problem: "idChanged", reason: "other id", id: "other" }),
  )
  await openSection("installed", "Installed")
  const line = page.getByRole("button", { name: "Linter", exact: true })
  await line.click()
  const held = server.holdNextCall("plugin.update")
  await page.getByRole("button", { name: "Update Linter" }).click()
  await line.click()
  // Longer than an atom nobody reads is kept.
  await new Promise((resolve) => setTimeout(resolve, 600))
  held.release()
  await vi.waitFor(() => expect(server.pluginUpdateAnswers).toEqual([]))
  await line.click()
  await expect.element(page.getByText(/holds another plugin, with the id “other”/)).toBeVisible()
})

test("a plugin installed from git is updated from its line, and uninstalled once confirmed", async () => {
  const server = await mountApp()
  server.externalPlugins.push(linter("trusted"))
  server.pluginStatuses.push(linterStatus)
  server.pluginUpdateAnswers.push(
    new PluginNotInstalled({ problem: "idChanged", reason: "other id", id: "other" }),
    { id: "linter", outcome: "unchanged", commit: "9f2c1d7e" },
  )
  await openSection("installed", "Installed")
  const line = page.getByRole("button", { name: "Linter", exact: true })
  await line.click()

  const update = page.getByRole("button", { name: "Update Linter" })
  await update.click()
  await expect.element(page.getByText(/holds another plugin, with the id “other”/)).toBeVisible()
  await page.getByRole("button", { name: "Retry" }).click()
  await expect.element(page.getByText("Up to date")).toBeVisible()

  await page.getByRole("button", { name: "Uninstall Linter…" }).click()
  await page.getByRole("button", { name: "Cancel" }).click()
  expect(server.externalPlugins).toHaveLength(1)
  await page.getByRole("button", { name: "Uninstall Linter…" }).click()
  await page.getByRole("button", { name: "Uninstall", exact: true }).click()
  await expect.element(line).not.toBeInTheDocument()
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
