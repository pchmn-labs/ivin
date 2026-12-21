import { Deferred, Effect, Fiber } from "effect"
import { expect, test } from "vitest"
import { makeAgentToolCalls } from "./agent-tool-calls.ts"

test("an approval asked with the token of a call already cancelled resolves with null without being asked", async () => {
  const outcome = await Effect.runPromise(
    Effect.gen(function* () {
      const calls = yield* makeAgentToolCalls
      const token = yield* Deferred.make<string>()
      const call = yield* calls
        .run((given) => Deferred.succeed(token, given).pipe(Effect.andThen(Effect.never)))
        .pipe(Effect.forkChild)
      const given = yield* Deferred.await(token)
      yield* Fiber.interrupt(call)
      let asked = false
      const choice = yield* calls.untilCancelled(
        given,
        Effect.sync(() => {
          asked = true
          return "yes"
        }),
      )
      return { choice, asked }
    }),
  )
  expect(outcome).toEqual({ choice: null, asked: false })
})

test("an approval asked with the token of a call that finished is asked as usual", async () => {
  const outcome = await Effect.runPromise(
    Effect.gen(function* () {
      const calls = yield* makeAgentToolCalls
      const given = yield* calls.run((call) => Effect.succeed(call))
      return yield* calls.untilCancelled(given, Effect.succeed("yes"))
    }),
  )
  expect(outcome).toBe("yes")
})
