import { defaultSettings } from "@ivin/contracts/setting"
import { HarnessVariables } from "@ivin/harness"
import { Effect, Layer, Stream } from "effect"
import { expect, test } from "vitest"
import { SettingDefaults } from "./setting-defaults.ts"
import { SettingsFile, layerSettingsFileOf } from "./settings-file.ts"
import { HarnessVariableChanges, layerUserHarnessVariables } from "./user-harness-variables.ts"

const withEnv = (env: string) => `{ "claude": { "env": ${env} } }`

test("a harness gets the variables the file holds when asked, and the last valid ones while it is broken", async () => {
  const seen = await Effect.runPromise(
    Effect.gen(function* () {
      const variablesOf = yield* HarnessVariables
      const { edit } = yield* SettingsFile
      const changes = yield* HarnessVariableChanges
      const first = [yield* variablesOf("claude"), yield* variablesOf("opencode")]
      let edited = false
      // Told once for the first read, then once for the edit.
      yield* changes.pipe(
        Stream.tap(() => {
          if (edited) return Effect.void
          edited = true
          return edit(() => Effect.succeed(withEnv('{ "A": "2" }')))
        }),
        Stream.take(2),
        Stream.runDrain,
      )
      const changed = yield* variablesOf("claude")
      yield* edit(() => Effect.succeed(withEnv('{ "PATH": "/bin" }')))
      return { first, changed, broken: yield* variablesOf("claude") }
    }).pipe(
      Effect.provide(
        layerUserHarnessVariables.pipe(
          Layer.provideMerge(layerSettingsFileOf([withEnv('{ "A": "1" }')])),
          Layer.provide(Layer.succeed(SettingDefaults)(defaultSettings)),
        ),
      ),
    ),
  )

  expect(seen).toEqual({ first: [{ A: "1" }, {}], changed: { A: "2" }, broken: { A: "2" } })
})
