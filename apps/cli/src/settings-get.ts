import { defaultSettings } from "@ivin/contracts/setting"
import { Effect } from "effect"
import { type Command } from "./command.ts"
import { Server } from "./connection.ts"
import { settingFailed } from "./settings-failure.ts"

const isSection = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)

// A setting of ivin's own is one line even when its value is an object, such as an agent's variables; a plugin's dotted key nests.
const isSetting = (path: string) => {
  const [section = "", key = "", ...rest] = path.split(".")
  const own: Readonly<Record<string, object>> = defaultSettings
  return rest.length === 0 && Object.hasOwn(own, section) && Object.hasOwn(own[section]!, key)
}

const linesOf = (value: unknown, path: string): string[] =>
  isSection(value) && !isSetting(path)
    ? Object.entries(value).flatMap(([key, inner]) =>
        linesOf(inner, path === "" ? key : `${path}.${key}`),
      )
    : [`${path} = ${JSON.stringify(value)}`]

export const settingsGet: Command = {
  name: "settings get",
  summary: "Print ivin's settings, or one of them",
  usage: "ivin settings get [path]",
  description:
    "Prints the settings ivin uses, one `path = value` line each, or the value at a dotted path such as tabs.stopAgentOnClose. A setting left out of settings.json has its default value.",
  options: {},
  maxArguments: 1,
  run: ({ positionals }) =>
    Effect.gen(function* () {
      const { client } = yield* Server
      const path = positionals[0] ?? null
      const value = yield* client["setting.get"]({ path }).pipe(
        Effect.catchTag("SettingPathUnknown", (error) => Effect.fail(settingFailed(error))),
      )
      return {
        ok: true,
        text:
          isSection(value) && !isSetting(path ?? "")
            ? linesOf(value, path ?? "").join("\n")
            : JSON.stringify(value),
        json: { path, value },
      }
    }).pipe(Effect.catchTag("RpcClientError", Effect.die)),
}
