import { Effect, PubSub, Stream, type Schema } from "effect"
import {
  SettingPathUnknown,
  SettingRpcs,
  SettingsFileInvalid,
  defaultSettings,
  type UserSettings,
} from "@ivin/contracts/setting"

export const fakeSettingSlice = () => {
  let current: UserSettings = { settings: defaultSettings, problem: null }
  const settingChanges = Effect.runSync(PubSub.unbounded<UserSettings>())
  const handlers = SettingRpcs.of({
    "setting.watch": () =>
      Stream.unwrap(
        Effect.map(PubSub.subscribe(settingChanges), (subscription) =>
          Stream.make(current).pipe(Stream.concat(Stream.fromSubscription(subscription))),
        ),
      ),
    "setting.get": ({ path }) =>
      Effect.suspend(() => {
        let value: unknown = current.settings
        for (const key of path === null ? [] : path.split(".")) {
          value = (value as Record<string, unknown> | undefined)?.[key]
        }
        return value === undefined
          ? Effect.fail(new SettingPathUnknown({ path: path ?? "", knownPaths: [] }))
          : Effect.succeed(value as Schema.Json)
      }),
    // Refuses while the file has a problem, as the server cannot edit a file it cannot parse.
    "setting.set": ({ path, value }: { path: string; value: unknown }) =>
      current.problem !== null
        ? Effect.fail(
            new SettingsFileInvalid({
              path: "~/.ivin/settings.json",
              reason: "notJson",
              parseError: null,
            }),
          )
        : Effect.sync(() => {
            const plugin = current.pluginSettings?.find(
              (setting) => `${setting.pluginId}.${setting.key}` === path,
            )
            if (plugin !== undefined) {
              current = {
                ...current,
                pluginSettings:
                  current.pluginSettings?.map((setting) =>
                    setting === plugin
                      ? { ...setting, value: value as never, ignored: false }
                      : setting,
                  ) ?? [],
                problem: null,
              }
              Effect.runSync(PubSub.publish(settingChanges, current))
              return
            }
            const [section, key] = path.split(".") as [string, string]
            const settings = structuredClone(current.settings) as Record<
              string,
              Record<string, unknown>
            >
            settings[section]![key] = value
            current = {
              ...current,
              settings: settings as UserSettings["settings"],
              problem: null,
            }
            Effect.runSync(PubSub.publish(settingChanges, current))
          }),
  })
  return {
    group: SettingRpcs,
    handlers,
    get current() {
      return current
    },
    controls: {
      userSettings: () => current.settings,
      // Streams the user's settings to `setting.watch`, as after a change to the file.
      setUserSettings: (next: UserSettings) => {
        current = next
        Effect.runSync(PubSub.publish(settingChanges, next))
      },
    },
  }
}
