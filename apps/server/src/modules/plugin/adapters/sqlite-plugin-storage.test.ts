import { Effect, Layer } from "effect"
import { expect, test } from "vitest"
import { layerDatabase } from "../../../shared/adapters/database.ts"
import { PluginStorage } from "../usecases/plugin-storage.ts"
import { layerSqlitePluginStorage } from "./sqlite-plugin-storage.ts"

const run = <A, E>(use: (storage: typeof PluginStorage.Service) => Effect.Effect<A, E>) =>
  Effect.runPromise(
    Effect.gen(function* () {
      return yield* use(yield* PluginStorage)
    }).pipe(
      Effect.provide(layerSqlitePluginStorage.pipe(Layer.provide(layerDatabase(":memory:")))),
      Effect.scoped,
    ),
  )

test("a value over 1 MB is refused", async () => {
  const result = await run((storage) =>
    storage.set("a", "big", "x".repeat(1_000_001)).pipe(Effect.flip),
  )

  expect(result.reason).toMatch(/over 1000000 bytes/)
})

test("a plugin's storage stops at 10 MB, and an overwrite counts only its new size", async () => {
  const chunk = "x".repeat(900_000)
  const result = await run((storage) =>
    Effect.gen(function* () {
      for (let i = 0; i < 11; i++) yield* storage.set("a", `k${i}`, chunk)
      const refused = yield* storage.set("a", "k11", chunk).pipe(Effect.flip)
      yield* storage.set("a", "k0", "small")
      yield* storage.set("b", "k0", chunk)
      return refused
    }),
  )

  expect(result.reason).toMatch(/would pass 10000000 bytes/)
})
