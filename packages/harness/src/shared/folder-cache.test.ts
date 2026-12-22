import { Deferred, Effect, Fiber } from "effect"
import { expect, test } from "vitest"
import { folderCache } from "./folder-cache.ts"
import type { Variables } from "./harness-variables.ts"

test("an answer asked for before the variables changed is not kept, even once they change back", async () => {
  const answers = await Effect.runPromise(
    Effect.gen(function* () {
      const cache = folderCache<string, never>(yield* Effect.scope)
      const list = (variables: Variables, ask: Effect.Effect<string>) =>
        Effect.suspend(() => {
          cache.keepOnly(variables)
          const key = cache.keyOf("/dev/ivin", [], variables)
          const kept = cache.get(key)
          if (kept !== undefined) return Effect.succeed(kept)
          return cache.once(
            key,
            Effect.tap(ask, (answer) => Effect.sync(() => cache.set(key, answer))),
          )
        })
      const started = yield* Deferred.make<void>()
      const held = yield* Deferred.make<string>()
      const slow = yield* Effect.forkChild(
        list(
          { A: "1" },
          Effect.andThen(Deferred.succeed(started, undefined), Deferred.await(held)),
        ),
      )
      yield* Deferred.await(started)
      yield* list({ A: "2" }, Effect.succeed("other"))
      yield* Deferred.succeed(held, "before")
      return [
        yield* Fiber.join(slow),
        yield* list({ A: "1" }, Effect.succeed("after")),
        yield* list({ A: "1" }, Effect.succeed("asked twice")),
      ]
    }).pipe(Effect.scoped),
  )

  expect(answers).toEqual(["before", "after", "after"])
})
