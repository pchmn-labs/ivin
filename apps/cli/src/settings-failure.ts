import {
  choicesText,
  listItemsText,
  type SettingPathUnknown,
  type SettingsFileInvalid,
  type SettingsFileUnavailable,
  type SettingValueInvalid,
} from "@ivin/contracts/setting"
import { CommandFailed } from "./command.ts"

const expectedText = ({ expected, allowed, items }: SettingValueInvalid) =>
  expected === "oneOf"
    ? choicesText(allowed ?? [])
    : expected === "list"
      ? listItemsText(items ?? [])
      : {
          boolean: "true or false",
          number: "a number",
          wholeNumber: "a whole number, 0 or more",
          stringOrNull: "a string, or null",
          string: "a string",
          variables: "an object of variable names and strings",
        }[expected]

export const settingFailed = (
  error: SettingPathUnknown | SettingValueInvalid | SettingsFileInvalid | SettingsFileUnavailable,
  value?: unknown,
) => {
  switch (error._tag) {
    case "SettingPathUnknown":
      return new CommandFailed({
        reason: "unknownSetting",
        message: `No setting is named "${error.path}". The settings are: ${error.knownPaths.join(", ")}.`,
      })
    case "SettingValueInvalid":
      if (error.variable !== undefined) {
        return new CommandFailed({
          reason: "invalidValue",
          message: `${error.path} cannot hold ${JSON.stringify(error.variable.name)}: ${error.variable.problem}`,
        })
      }
      return new CommandFailed({
        reason: "invalidValue",
        message: `${error.path} takes ${expectedText(error)}, not ${JSON.stringify(value)}.`,
      })
    case "SettingsFileUnavailable":
      return new CommandFailed({
        reason: "unavailableFile",
        message: `ivin could not ${error.action} ${error.path}. Check that it and its folder are accessible to you, then run the command again.`,
      })
    case "SettingsFileInvalid": {
      const { parseError } = error
      const problem =
        error.reason === "notAnObject"
          ? "does not hold an object"
          : parseError === null
            ? "is not valid JSON"
            : `is not valid JSON: ${parseError.code} at line ${parseError.line}, column ${parseError.column}`
      return new CommandFailed({
        reason: "invalidFile",
        message: `${error.path} ${problem}. Fix it, then run the command again.`,
      })
    }
  }
}
