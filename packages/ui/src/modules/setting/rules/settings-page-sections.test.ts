import type { PluginSetting } from "@ivin/contracts/setting"
import { expect, test } from "vitest"
import { sectionOfPlugin, settingsPageSections } from "./settings-page-sections.ts"

const setting = (key: string, extra: Partial<PluginSetting> = {}): PluginSetting => ({
  pluginId: "prs",
  pluginName: "Session PRs",
  key,
  type: "number",
  default: 2,
  title: `Title of ${key}`,
  description: `About ${key}.`,
  value: 2,
  ignored: false,
  ...extra,
})

const keys = (sections: ReturnType<typeof settingsPageSections>, group: "app" | "plugins") =>
  sections.filter((section) => section.group === group).map(({ key }) => key)

test("the app's nine sections come first, Keybindings after Views, then Installed, Trust and one entry per plugin with settings", () => {
  const sections = settingsPageSections([setting("a"), setting("b")], [])
  expect(keys(sections, "app")).toEqual([
    "sessions",
    "harnesses",
    "appearance",
    "files",
    "views",
    "keybindings",
    "storage",
    "updates",
    "commandLine",
  ])
  expect(keys(sections, "plugins")).toEqual(["installed", "trust", "plugin:prs"])
  const prs = sections.find(({ key }) => key === "plugin:prs")
  expect(prs).toMatchObject({ title: "Session PRs", pluginId: "prs" })
  expect(
    prs?.settings.map(({ path, label, description }) => ({ path, label, description })),
  ).toEqual([
    { path: "prs.a", label: "Title of a", description: "About a." },
    { path: "prs.b", label: "Title of b", description: "About b." },
  ])
})

test("the app's own settings are spread over the sections by subject", () => {
  const paths = (key: string) =>
    settingsPageSections([], [])
      .find((section) => section.key === key)
      ?.settings.map((s) => s.path)
  expect(paths("sessions")).toEqual([
    "tabs.stopAgentOnClose",
    "tabs.newTabPosition",
    "agents.stopWhenIdleMinutes",
    "agents.promptSuggestions",
    "agents.sessionMessages",
    "agents.sessionCreation",
    "agents.sessionMessageDepth",
    "worktrees.newSessionFolder",
    "worktrees.removeOnTabClose",
  ])
  expect(paths("appearance")).toEqual([
    "window.colorScheme",
    "window.darkTheme",
    "window.lightTheme",
    "window.layout",
    "window.surface",
    "window.historyButtons",
    "sidebar.layout",
    "transcript.stepLine",
    "transcript.messageActions",
  ])
  expect(paths("files")).toEqual(["files.folderIcons"])
})

test("a string setting with allowed values is a choice", () => {
  const [pluginSection] = settingsPageSections(
    [
      setting("layout", {
        type: "string",
        default: "rail",
        value: "rail",
        values: ["rail", "strip"],
      }),
    ],
    [],
  ).filter(({ pluginId }) => pluginId !== undefined)
  expect(pluginSection?.settings[0]?.choices).toEqual([
    { value: "rail", label: "rail" },
    { value: "strip", label: "strip" },
  ])
})

test("a plugin with its own section and no setting still gets an entry, under its name", () => {
  const sections = settingsPageSections(
    [],
    ["tools", "misc"],
    new Map([["tools", { name: "Tools" }]]),
  )
  expect(sections.find(({ key }) => key === "plugin:tools")).toMatchObject({
    title: "Tools",
    settings: [],
  })
  expect(sections.find(({ key }) => key === "plugin:misc")?.title).toBe("misc")
})

test("a view's placement setting shows in Views and leaves its plugin no entry", () => {
  const placement = setting("file.placement", {
    pluginId: "files",
    pluginName: "Files",
    type: "string",
    default: "subView",
    value: "subView",
    values: ["subView", "sheet"],
  })
  const sections = settingsPageSections([placement], [])
  expect(sections.find(({ key }) => key === "views")?.settings.map((s) => s.path)).toEqual([
    "webPages.maxLoaded",
    "webPages.agentCursorMs",
    "files.file.placement",
  ])
  expect(keys(sections, "plugins")).toEqual(["installed", "trust"])
  expect(sectionOfPlugin(sections, "files")?.key).toBe("views")
})

test("a plugin that names a section of the app shows its settings and its section there, with no entry of its own", () => {
  const plugins = new Map([["prs", { name: "Session PRs", settingsSection: "files" }]])
  const sections = settingsPageSections([setting("a")], ["prs"], plugins)
  const files = sections.find(({ key }) => key === "files")
  expect(files?.settings.map((s) => s.path)).toEqual(["files.folderIcons", "prs.a"])
  expect(files?.pluginIds).toEqual(["prs"])
  expect(keys(sections, "plugins")).toEqual(["installed", "trust"])
})

test("a name that is not a section of the app leaves the plugin its own entry", () => {
  const plugins = new Map([["prs", { name: "Session PRs", settingsSection: "nope" }]])
  const sections = settingsPageSections([setting("a")], [], plugins)
  expect(keys(sections, "plugins")).toEqual(["installed", "trust", "plugin:prs"])
  expect(sectionOfPlugin(sections, "prs")?.key).toBe("plugin:prs")
})

test("a plugin with no settings is in no section", () => {
  expect(sectionOfPlugin(settingsPageSections([], []), "usage")).toBeNull()
})

test("a plugin with its own entry is linked to it, not to the section that hosts its placement", () => {
  const placement = setting("file.placement", { type: "string", default: "sheet", value: "sheet" })
  const sections = settingsPageSections([placement, setting("a")], [])
  expect(sectionOfPlugin(sections, "prs")?.key).toBe("plugin:prs")
})

test("a plugin that names Storage or Command line keeps its settings in that section", () => {
  const plugins = new Map([["prs", { name: "Session PRs", settingsSection: "storage" }]])
  const sections = settingsPageSections([setting("a")], [], plugins)
  expect(sections.find(({ key }) => key === "storage")?.settings.map((s) => s.path)).toEqual([
    "prs.a",
  ])
})
