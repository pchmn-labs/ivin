import { defaultSettings, defaultSettingsFor, type UserSettings } from "@ivin/contracts/setting"
import { expect, test } from "vitest"
import { readSettingsFile } from "./read-settings-file.ts"

const initial = { settings: defaultSettings, problem: null }
const readWithDefaults = (previous: UserSettings, text: string | null) =>
  readSettingsFile(previous, text, defaultSettings)

test("a missing or empty file holds the default settings: every switch on, two panels and the strip", () => {
  expect(readWithDefaults(initial, null)).toEqual(initial)
  expect(readWithDefaults(initial, " \n")).toEqual(initial)
})

test("a setting in the file replaces its default, and one left out falls back to it", () => {
  const off = {
    settings: {
      tabs: { stopAgentOnClose: false, newTabPosition: "afterCurrent" as const },
      worktrees: { removeOnTabClose: false, newSessionFolder: "checkout" as const },
      files: { folderIcons: false },
      window: {
        layout: "plane" as const,
        surface: "flat" as const,
        colorScheme: "system" as const,
        darkTheme: "forest",
        lightTheme: "forest",
        historyButtons: true,
      },
      sidebar: { layout: "rail" as const },
      transcript: { stepLine: "onHover" as const, messageActions: "floating" as const },
      agents: {
        stopWhenIdleMinutes: 0,
        promptSuggestions: true,
        defaultHarness: "claude" as const,
        sessionMessages: "ask" as const,
        sessionCreation: "ask" as const,
        sessionMessageDepth: 0,
      },
      claude: defaultSettings.claude,
      opencode: defaultSettings.opencode,
      agy: defaultSettings.agy,
      updates: { automaticCheck: true, beta: false },
      webPages: { maxLoaded: 4, agentCursorMs: 500 },
    },
    problem: null,
  }
  const text = `{
    // keep agents running
    "tabs": { "stopAgentOnClose": false, "newTabPosition": "afterCurrent" },
    "worktrees": { "newSessionFolder": "newWorktree" },
    "files": { "folderIcons": false },
    "window": { "layout": "plane", "surface": "relief", "colorScheme": "light", "darkTheme": "mine", "historyButtons": false },
    "sidebar": { "layout": "rail" },
    "transcript": { "stepLine": "always", "messageActions": "inline" },
    "agents": { "stopWhenIdleMinutes": 0, "promptSuggestions": false, "defaultHarness": "opencode", "sessionMessages": "allow", "sessionCreation": "allow", "sessionMessageDepth": 6 },
    "opencode": { "model": "anthropic/sonnet", "effort": "" },
    "webPages": { "maxLoaded": 3, "agentCursorMs": 0 },
    "editor": { "fontSize": 13 },
  }`
  expect(readWithDefaults(off, text)).toEqual({
    settings: {
      tabs: { stopAgentOnClose: false, newTabPosition: "afterCurrent" as const },
      worktrees: { removeOnTabClose: true, newSessionFolder: "newWorktree" },
      files: { folderIcons: false },
      window: {
        layout: "plane",
        surface: "relief",
        colorScheme: "light",
        darkTheme: "mine",
        lightTheme: "forest",
        historyButtons: false,
      },
      sidebar: { layout: "rail" },
      transcript: { stepLine: "always", messageActions: "inline" },
      agents: {
        stopWhenIdleMinutes: 0,
        promptSuggestions: false,
        defaultHarness: "opencode",
        sessionMessages: "allow",
        sessionCreation: "allow",
        sessionMessageDepth: 6,
      },
      claude: defaultSettings.claude,
      opencode: { model: "anthropic/sonnet", effort: null, permissionMode: null, env: {} },
      agy: defaultSettings.agy,
      updates: { automaticCheck: true, beta: false },
      webPages: { maxLoaded: 3, agentCursorMs: 0 },
    },
    problem: null,
  })
})

test("an invalid file keeps the previous settings and names its problem", () => {
  const previous = {
    settings: { ...defaultSettings, tabs: { ...defaultSettings.tabs, stopAgentOnClose: false } },
    problem: null,
  }
  expect(readWithDefaults(previous, "{")).toEqual({
    settings: previous.settings,
    problem: { reason: "notJson", setting: null },
  })
  expect(readWithDefaults(previous, "[]").problem).toEqual({ reason: "notAnObject", setting: null })
  expect(readWithDefaults(previous, `{ "tabs": 1 }`)).toEqual({
    settings: previous.settings,
    problem: { reason: "invalidSetting", setting: "tabs" },
  })
  expect(
    readWithDefaults(previous, `{ "worktrees": { "removeOnTabClose": "no" } }`).problem,
  ).toEqual({ reason: "invalidSetting", setting: "worktrees.removeOnTabClose" })
  expect(readWithDefaults(previous, `{ "files": { "folderIcons": 1 } }`).problem).toEqual({
    reason: "invalidSetting",
    setting: "files.folderIcons",
  })
  expect(readWithDefaults(previous, `{ "window": { "layout": "floating" } }`).problem).toEqual({
    reason: "invalidSetting",
    setting: "window.layout",
  })
  expect(readWithDefaults(previous, `{ "window": { "surface": "glass" } }`).problem).toEqual({
    reason: "invalidSetting",
    setting: "window.surface",
  })
  expect(readWithDefaults(previous, `{ "sidebar": { "layout": "column" } }`).problem).toEqual({
    reason: "invalidSetting",
    setting: "sidebar.layout",
  })
  for (const minutes of ["10", -1, 1.5, null]) {
    expect(
      readWithDefaults(
        previous,
        `{ "agents": { "stopWhenIdleMinutes": ${JSON.stringify(minutes)} } }`,
      ).problem,
    ).toEqual({ reason: "invalidSetting", setting: "agents.stopWhenIdleMinutes" })
  }
  for (const pages of [0, 2.5, "8"]) {
    expect(
      readWithDefaults(previous, `{ "webPages": { "maxLoaded": ${JSON.stringify(pages)} } }`)
        .problem,
    ).toEqual({ reason: "invalidSetting", setting: "webPages.maxLoaded" })
  }
})

test("a beta install reads betas as on until the file sets them", () => {
  const defaults = defaultSettingsFor("0.1.0-beta.0")
  expect(readSettingsFile(initial, null, defaults).settings.updates.beta).toBe(true)
  expect(readSettingsFile(initial, "{}", defaults).settings.updates.beta).toBe(true)
  expect(
    readSettingsFile(initial, '{ "updates": { "beta": false } }', defaults).settings.updates.beta,
  ).toBe(false)
  expect(readSettingsFile(initial, '{ "updates": { "beta": 1 } }', defaults).problem).toEqual({
    reason: "invalidSetting",
    setting: "updates.beta",
  })
})

test("each agent has its own variables, and a refused one is named and keeps the last valid settings", () => {
  const valid = readWithDefaults(initial, '{ "opencode": { "env": { "OPENCODE_FLAGS": "todo" } } }')
  expect(valid.settings.opencode.env).toEqual({ OPENCODE_FLAGS: "todo" })
  expect(valid.settings.claude.env).toEqual({})

  for (const [env, setting] of [
    ['{ "PATH": "/bin" }', "opencode.env.PATH"],
    ['{ "A": 1 }', "opencode.env.A"],
    ['["A"]', "opencode.env"],
  ]) {
    expect(readWithDefaults(valid, `{ "opencode": { "env": ${env} } }`)).toEqual({
      settings: valid.settings,
      problem: { reason: "invalidSetting", setting },
    })
  }
})
