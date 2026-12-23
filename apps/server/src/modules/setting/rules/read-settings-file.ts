import { type EnvironmentVariables, invalidVariable } from "@ivin/contracts/environment-variable"
import type { RunDefaults } from "@ivin/contracts/harness"
import { Settings, type SettingsFileProblem, type UserSettings } from "@ivin/contracts/setting"
import { parseJsonc } from "@ivin/contracts/jsonc"

class Invalid {
  constructor(readonly problem: SettingsFileProblem) {}
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)

const sectionOf = (file: Record<string, unknown>, key: string) => {
  const value = file[key]
  if (value === undefined) return {}
  if (!isObject(value)) throw new Invalid({ reason: "invalidSetting", setting: key })
  return value
}

const booleanOf = (
  file: Record<string, unknown>,
  section: string,
  key: string,
  fallback: boolean,
) => {
  const value = sectionOf(file, section)[key]
  if (value === undefined) return fallback
  if (typeof value !== "boolean") {
    throw new Invalid({ reason: "invalidSetting", setting: `${section}.${key}` })
  }
  return value
}

const wholeNumberOf = (
  file: Record<string, unknown>,
  section: string,
  key: string,
  fallback: number,
  min: number,
) => {
  const value = sectionOf(file, section)[key]
  if (value === undefined) return fallback
  if (typeof value !== "number" || !Number.isInteger(value) || value < min) {
    throw new Invalid({ reason: "invalidSetting", setting: `${section}.${key}` })
  }
  return value
}

const choiceOf = <Value extends string>(
  file: Record<string, unknown>,
  section: string,
  key: string,
  values: ReadonlyArray<Value>,
  fallback: Value,
): Value => {
  const value = sectionOf(file, section)[key]
  if (value === undefined) return fallback
  if (!values.includes(value as Value)) {
    throw new Invalid({ reason: "invalidSetting", setting: `${section}.${key}` })
  }
  return value as Value
}

const textOf = (file: Record<string, unknown>, section: string, key: string, fallback: string) => {
  const value = sectionOf(file, section)[key]
  if (value === undefined) return fallback
  if (typeof value !== "string") {
    throw new Invalid({ reason: "invalidSetting", setting: `${section}.${key}` })
  }
  return value
}

// Null, or an empty string, leaves the choice to the harness.
const nullableTextOf = (
  file: Record<string, unknown>,
  section: string,
  key: string,
  fallback: string | null,
) => {
  const value = sectionOf(file, section)[key]
  if (value === undefined) return fallback
  if (value !== null && typeof value !== "string") {
    throw new Invalid({ reason: "invalidSetting", setting: `${section}.${key}` })
  }
  return value === "" ? null : value
}

const runDefaultsOf = (
  file: Record<string, unknown>,
  section: string,
  fallback: RunDefaults,
): RunDefaults => ({
  model: nullableTextOf(file, section, "model", fallback.model),
  effort: nullableTextOf(file, section, "effort", fallback.effort),
  permissionMode: nullableTextOf(file, section, "permissionMode", fallback.permissionMode),
})

const variablesOf = (
  file: Record<string, unknown>,
  section: string,
  fallback: EnvironmentVariables,
): EnvironmentVariables => {
  const value = sectionOf(file, section)["env"]
  if (value === undefined) return fallback
  if (!isObject(value)) throw new Invalid({ reason: "invalidSetting", setting: `${section}.env` })
  const invalid = invalidVariable(value)
  if (invalid !== null)
    throw new Invalid({ reason: "invalidSetting", setting: `${section}.env.${invalid.name}` })
  return value as EnvironmentVariables
}

const read = (text: string | null, defaults: Settings): Settings => {
  if (text === null || text.trim() === "") return defaults
  const parsed = parseJsonc(text)
  if (!parsed.ok) throw new Invalid({ reason: "notJson", setting: null })
  const file = parsed.value
  if (!isObject(file)) throw new Invalid({ reason: "notAnObject", setting: null })
  return {
    tabs: {
      stopAgentOnClose: booleanOf(file, "tabs", "stopAgentOnClose", defaults.tabs.stopAgentOnClose),
      newTabPosition: choiceOf(
        file,
        "tabs",
        "newTabPosition",
        Settings.fields.tabs.fields.newTabPosition.literals,
        defaults.tabs.newTabPosition,
      ),
    },
    worktrees: {
      removeOnTabClose: booleanOf(
        file,
        "worktrees",
        "removeOnTabClose",
        defaults.worktrees.removeOnTabClose,
      ),
      newSessionFolder: choiceOf(
        file,
        "worktrees",
        "newSessionFolder",
        Settings.fields.worktrees.fields.newSessionFolder.literals,
        defaults.worktrees.newSessionFolder,
      ),
    },
    files: {
      folderIcons: booleanOf(file, "files", "folderIcons", defaults.files.folderIcons),
    },
    window: {
      layout: choiceOf(
        file,
        "window",
        "layout",
        Settings.fields.window.fields.layout.literals,
        defaults.window.layout,
      ),
      surface: choiceOf(
        file,
        "window",
        "surface",
        Settings.fields.window.fields.surface.literals,
        defaults.window.surface,
      ),
      colorScheme: choiceOf(
        file,
        "window",
        "colorScheme",
        Settings.fields.window.fields.colorScheme.literals,
        defaults.window.colorScheme,
      ),
      darkTheme: textOf(file, "window", "darkTheme", defaults.window.darkTheme),
      lightTheme: textOf(file, "window", "lightTheme", defaults.window.lightTheme),
      historyButtons: booleanOf(file, "window", "historyButtons", defaults.window.historyButtons),
    },
    sidebar: {
      layout: choiceOf(
        file,
        "sidebar",
        "layout",
        Settings.fields.sidebar.fields.layout.literals,
        defaults.sidebar.layout,
      ),
    },
    transcript: {
      stepLine: choiceOf(
        file,
        "transcript",
        "stepLine",
        Settings.fields.transcript.fields.stepLine.literals,
        defaults.transcript.stepLine,
      ),
      messageActions: choiceOf(
        file,
        "transcript",
        "messageActions",
        Settings.fields.transcript.fields.messageActions.literals,
        defaults.transcript.messageActions,
      ),
    },
    agents: {
      stopWhenIdleMinutes: wholeNumberOf(
        file,
        "agents",
        "stopWhenIdleMinutes",
        defaults.agents.stopWhenIdleMinutes,
        0,
      ),
      promptSuggestions: booleanOf(
        file,
        "agents",
        "promptSuggestions",
        defaults.agents.promptSuggestions,
      ),
      defaultHarness: choiceOf(
        file,
        "agents",
        "defaultHarness",
        Settings.fields.agents.fields.defaultHarness.literals,
        defaults.agents.defaultHarness,
      ),
      sessionMessages: choiceOf(
        file,
        "agents",
        "sessionMessages",
        Settings.fields.agents.fields.sessionMessages.literals,
        defaults.agents.sessionMessages,
      ),
      sessionCreation: choiceOf(
        file,
        "agents",
        "sessionCreation",
        Settings.fields.agents.fields.sessionCreation.literals,
        defaults.agents.sessionCreation,
      ),
      sessionMessageDepth: wholeNumberOf(
        file,
        "agents",
        "sessionMessageDepth",
        defaults.agents.sessionMessageDepth,
        0,
      ),
    },
    claude: {
      ...runDefaultsOf(file, "claude", defaults.claude),
      showThinking: booleanOf(file, "claude", "showThinking", defaults.claude.showThinking),
      env: variablesOf(file, "claude", defaults.claude.env),
    },
    opencode: {
      ...runDefaultsOf(file, "opencode", defaults.opencode),
      env: variablesOf(file, "opencode", defaults.opencode.env),
    },
    agy: {
      ...runDefaultsOf(file, "agy", defaults.agy),
      env: variablesOf(file, "agy", defaults.agy.env),
    },
    updates: {
      automaticCheck: booleanOf(file, "updates", "automaticCheck", defaults.updates.automaticCheck),
      beta: booleanOf(file, "updates", "beta", defaults.updates.beta),
    },
    webPages: {
      maxLoaded: wholeNumberOf(file, "webPages", "maxLoaded", defaults.webPages.maxLoaded, 1),
      agentCursorMs: wholeNumberOf(
        file,
        "webPages",
        "agentCursorMs",
        defaults.webPages.agentCursorMs,
        0,
      ),
    },
  }
}

export const readSettingsFile = (
  previous: UserSettings,
  text: string | null,
  defaults: Settings,
): UserSettings => {
  try {
    return { settings: read(text, defaults), problem: null }
  } catch (error) {
    if (!(error instanceof Invalid)) throw error
    return { settings: previous.settings, problem: error.problem }
  }
}
