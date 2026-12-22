import { type Harness, UserHarness } from "@ivin/contracts/harness"
import type { Settings, UserSettings } from "@ivin/contracts/setting"
import { HarnessVariables, type Variables } from "@ivin/harness"
import { Context, Effect, Layer, Schema, Stream, SubscriptionRef } from "effect"
import { readSettingsFile } from "../rules/read-settings-file.ts"
import { SettingDefaults } from "./setting-defaults.ts"
import { SettingsFile } from "./settings-file.ts"

const variablesOf = (settings: Settings, harness: Harness): Variables =>
  Schema.is(UserHarness)(harness) ? settings[harness].env : {}

// Emits once when the file is read, then after each change of a harness's variables.
export class HarnessVariableChanges extends Context.Service<
  HarnessVariableChanges,
  Stream.Stream<void>
>()("ivin/server/HarnessVariableChanges") {}

// Reads the file itself: the harnesses are built before `CurrentSettings`, which needs the plugins.
export const layerUserHarnessVariables = Layer.effectContext(
  Effect.gen(function* () {
    const file = yield* SettingsFile
    const defaults = yield* SettingDefaults
    const user = yield* SubscriptionRef.make<UserSettings>({ settings: defaults, problem: null })
    const adopt = (text: string | null) =>
      SubscriptionRef.updateAndGet(user, (previous) => readSettingsFile(previous, text, defaults))
    // Read again at each process start: the watcher tells of a change a moment after it.
    const current = file.read.pipe(
      Effect.flatMap(adopt),
      Effect.catch(() => SubscriptionRef.get(user)),
    )
    yield* file.contents.pipe(Stream.runForEach(adopt), Effect.forkScoped)
    const changes = Stream.unwrap(Effect.as(current, SubscriptionRef.changes(user))).pipe(
      Stream.map(({ settings }) =>
        JSON.stringify(UserHarness.literals.map((harness) => variablesOf(settings, harness))),
      ),
      Stream.changes,
      Stream.map(() => undefined),
    )
    return Context.make(HarnessVariables, (harness: Harness) =>
      Effect.map(current, ({ settings }) => variablesOf(settings, harness)),
    ).pipe(Context.add(HarnessVariableChanges, changes))
  }),
)
