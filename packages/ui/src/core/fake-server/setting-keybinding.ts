import { Effect, PubSub, Stream, type Schema } from "effect"
import {
  KeybindingsFileInvalid,
  type Keybinding,
  type KeybindingEdit,
  type UserKeybindings,
} from "@ivin/contracts/keybinding"
import { SettingPathUnknown, SettingsFileInvalid, type UserSettings } from "@ivin/contracts/setting"
import type { FakeState, RpcHandlers } from "./state.ts"

export const makeSettingKeybinding = (state: FakeState) => {
  const keybindingChanges = Effect.runSync(PubSub.unbounded<UserKeybindings>())
  const settingChanges = Effect.runSync(PubSub.unbounded<UserSettings>())
  const handlers = {
    "keybinding.edit": ({ edits }: { edits: ReadonlyArray<KeybindingEdit> }) =>
      state.userKeybindings.problem !== null
        ? Effect.fail(
            new KeybindingsFileInvalid({
              path: "~/.ivin/keybindings.json",
              ...state.userKeybindings.problem,
            }),
          )
        : Effect.sync(() => {
            const same = (a: Keybinding, b: Keybinding) =>
              a.key === b.key && a.command === b.command && a.when === b.when
            const keybindings = edits.reduce<ReadonlyArray<Keybinding>>((list, edit) => {
              switch (edit._tag) {
                case "add":
                  return [...list, edit.keybinding]
                case "remove": {
                  const index = list.findIndex((entry) => same(entry, edit.keybinding))
                  return index === -1 ? list : list.toSpliced(index, 1)
                }
                case "replace": {
                  const index = list.findIndex((entry) => same(entry, edit.keybinding))
                  return index === -1 ? [...list, edit.with] : list.with(index, edit.with)
                }
                case "reset":
                  return list.filter(
                    ({ command }) => command !== edit.command && command !== `-${edit.command}`,
                  )
              }
            }, state.userKeybindings.keybindings)
            state.userKeybindings = { keybindings, problem: null }
            Effect.runSync(PubSub.publish(keybindingChanges, state.userKeybindings))
          }),
    "keybinding.watch": () =>
      Stream.unwrap(
        Effect.map(PubSub.subscribe(keybindingChanges), (subscription) =>
          Stream.make(state.userKeybindings).pipe(
            Stream.concat(Stream.fromSubscription(subscription)),
          ),
        ),
      ),
    "setting.watch": () =>
      Stream.unwrap(
        Effect.map(PubSub.subscribe(settingChanges), (subscription) =>
          Stream.make(state.userSettings).pipe(
            Stream.concat(Stream.fromSubscription(subscription)),
          ),
        ),
      ),
    // Refuses while the file has a problem, as the server cannot edit a file it cannot parse.
    "setting.get": ({ path }) =>
      Effect.suspend(() => {
        let value: unknown = state.userSettings.settings
        for (const key of path === null ? [] : path.split(".")) {
          value = (value as Record<string, unknown> | undefined)?.[key]
        }
        return value === undefined
          ? Effect.fail(new SettingPathUnknown({ path: path ?? "", knownPaths: [] }))
          : Effect.succeed(value as Schema.Json)
      }),
    "setting.set": ({ path, value }: { path: string; value: unknown }) =>
      state.userSettings.problem !== null
        ? Effect.fail(
            new SettingsFileInvalid({
              path: "~/.ivin/settings.json",
              reason: "notJson",
              parseError: null,
            }),
          )
        : Effect.sync(() => {
            const plugin = state.userSettings.pluginSettings?.find(
              (setting) => `${setting.pluginId}.${setting.key}` === path,
            )
            if (plugin !== undefined) {
              state.userSettings = {
                ...state.userSettings,
                pluginSettings:
                  state.userSettings.pluginSettings?.map((setting) =>
                    setting === plugin
                      ? { ...setting, value: value as never, ignored: false }
                      : setting,
                  ) ?? [],
                problem: null,
              }
              Effect.runSync(PubSub.publish(settingChanges, state.userSettings))
              return
            }
            const [section, key] = path.split(".") as [string, string]
            const settings = structuredClone(state.userSettings.settings) as Record<
              string,
              Record<string, unknown>
            >
            settings[section]![key] = value
            state.userSettings = {
              ...state.userSettings,
              settings: settings as UserSettings["settings"],
              problem: null,
            }
            Effect.runSync(PubSub.publish(settingChanges, state.userSettings))
          }),
  } satisfies Partial<RpcHandlers>
  return {
    handlers,
    controls: {
      userSettings: () => state.userSettings.settings,
      setUserSettings: (next: UserSettings) => {
        state.userSettings = next
        Effect.runSync(PubSub.publish(settingChanges, next))
      },
      setUserKeybindings: (next: UserKeybindings) => {
        state.userKeybindings = next
        Effect.runSync(PubSub.publish(keybindingChanges, next))
      },
    },
  }
}
