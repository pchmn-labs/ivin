import { variableNameProblem } from "@ivin/contracts/environment-variable"
import {
  choicesText,
  defaultSettings,
  listItemsText,
  settingSections,
  type SettingsFileInvalid,
  type SettingsFileUnavailable,
  type PluginSetting,
  type SettingsFileProblem,
} from "@ivin/contracts/setting"
import { settingValue } from "./setting-value.ts"

export const SETTINGS_FILE = "~/.ivin/settings.json"

const takes = (path: string) => {
  const choices = settingSections
    .flatMap((section) => section.settings)
    .find((setting) => setting.path === path)?.choices
  if (choices !== undefined) return choicesText(choices.map((choice) => choice.value))
  const count = settingSections
    .flatMap((section) => section.settings)
    .find((setting) => setting.path === path)?.count
  if (count !== undefined) return `a whole number of ${count.unit}, ${count.min} or more`
  const value = settingValue(defaultSettings, path)
  if (typeof value === "boolean") return "true or false"
  if (typeof value === "number") return "a number"
  if (typeof value === "string") return "a string"
  // Only a string setting defaults to null.
  if (value === null) return "a string, or null"
  if (path.endsWith(".env")) return "an object of variable names and strings"
  return "an object of settings"
}

export const settingsProblemMessage = ({ reason, setting }: SettingsFileProblem): string => {
  if (reason === "notJson") return `${SETTINGS_FILE} is not valid JSON.`
  if (reason === "notAnObject") return `${SETTINGS_FILE} does not hold an object.`
  if (setting === null) return `${SETTINGS_FILE} holds a setting of the wrong type.`
  const variable = /^(\w+\.env)\.(.*)$/s.exec(setting)
  if (variable !== null) {
    const [, path, name] = variable as unknown as [string, string, string]
    const problem = variableNameProblem(name) ?? "Its value must be a string."
    return `${path} in ${SETTINGS_FILE} cannot hold ${JSON.stringify(name)}. ${problem}`
  }
  return `${setting} in ${SETTINGS_FILE} takes ${takes(setting)}.`
}

const isFileInvalid = (error: unknown): error is SettingsFileInvalid =>
  typeof error === "object" &&
  error !== null &&
  "_tag" in error &&
  error._tag === "SettingsFileInvalid"

const isFileUnavailable = (error: unknown): error is SettingsFileUnavailable =>
  typeof error === "object" &&
  error !== null &&
  "_tag" in error &&
  error._tag === "SettingsFileUnavailable"

export const saveFailureMessage = (error: unknown): string => {
  if (isFileInvalid(error)) {
    return `Not saved: ${settingsProblemMessage({ reason: error.reason, setting: null })} Fix it, then try again.`
  }
  if (isFileUnavailable(error)) {
    return `Not saved: ivin could not ${error.action} ${SETTINGS_FILE}. Check that it and its folder are accessible to you, then try again.`
  }
  return "The setting was not saved."
}

export const ignoredPluginSettingMessage = (setting: PluginSetting): string => {
  const takes =
    setting.values !== undefined
      ? choicesText(setting.values)
      : setting.type === "list"
        ? listItemsText(setting.items ?? [])
        : setting.type === "boolean"
          ? "true or false"
          : setting.type === "number"
            ? "a number"
            : "a string"
  return `${setting.pluginId}.${setting.key} in ${SETTINGS_FILE} takes ${takes}. Its default is used until you fix it.`
}
