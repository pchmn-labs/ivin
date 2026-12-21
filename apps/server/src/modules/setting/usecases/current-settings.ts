import {
  type PluginSetting,
  type PluginSettingDeclaration,
  type Settings,
  type UserSettings,
} from "@ivin/contracts/setting"
import { Context, Effect, Layer, Stream, SubscriptionRef } from "effect"
import { fileObjectOf, resolvePluginSettings } from "../rules/plugin-settings.ts"
import { readSettingsFile } from "../rules/read-settings-file.ts"
import { PluginSettingDeclarations } from "./plugin-setting-declarations.ts"
import { SettingDefaults } from "./setting-defaults.ts"
import { SettingsFile } from "./settings-file.ts"

export class CurrentSettings extends Context.Service<
  CurrentSettings,
  {
    readonly get: Effect.Effect<Settings>
    readonly pluginSettings: Effect.Effect<ReadonlyArray<PluginSetting>>
    // The current value first, then each change.
    readonly changes: Stream.Stream<UserSettings>
  }
>()("ivin/server/CurrentSettings") {}

interface State {
  readonly user: UserSettings
  readonly file: Record<string, unknown>
}

export const layerCurrentSettings = Layer.effect(CurrentSettings)(
  Effect.gen(function* () {
    const file = yield* SettingsFile
    const defaults = yield* SettingDefaults
    const declarations = yield* PluginSettingDeclarations
    const ref = yield* SubscriptionRef.make<State>({
      user: { settings: defaults, problem: null },
      file: {},
    })
    yield* file.contents.pipe(
      Stream.runForEach((text) =>
        SubscriptionRef.get(ref).pipe(
          Effect.map(({ user, file }) => ({
            user: readSettingsFile(user, text, defaults),
            file: fileObjectOf(text, file),
          })),
          Effect.tap(({ user: { problem } }) =>
            problem === null
              ? Effect.void
              : Effect.logWarning("settings.json is invalid, keeping the last valid one", problem),
          ),
          Effect.flatMap((next) => SubscriptionRef.set(ref, next)),
        ),
      ),
      Effect.forkScoped,
    )
    const declared = yield* SubscriptionRef.make(yield* declarations.current)
    const readDeclarations = Effect.flatMap(declarations.current, (next) =>
      SubscriptionRef.set(declared, next),
    )
    yield* declarations.changed.pipe(
      Stream.runForEach(() => readDeclarations),
      Effect.forkScoped,
    )
    const withPlugins = (declared: ReadonlyArray<PluginSettingDeclaration>) => (state: State) =>
      ({
        ...state.user,
        pluginSettings: resolvePluginSettings(state.file, declared),
      }) satisfies UserSettings
    return {
      get: SubscriptionRef.get(ref).pipe(Effect.map(({ user }) => user.settings)),
      pluginSettings: Effect.gen(function* () {
        const current = yield* declarations.current
        return withPlugins(current)(yield* SubscriptionRef.get(ref)).pluginSettings
      }),
      changes: Stream.unwrap(
        Effect.as(
          readDeclarations,
          Stream.zipLatest(
            SubscriptionRef.changes(ref),
            // As JSON: each read of the manifests gives new arrays, though most edits change no setting.
            SubscriptionRef.changes(declared).pipe(
              Stream.changesWith((a, b) => JSON.stringify(a) === JSON.stringify(b)),
            ),
          ).pipe(Stream.map(([state, current]) => withPlugins(current)(state))),
        ),
      ),
    }
  }),
)
