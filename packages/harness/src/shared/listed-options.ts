import type { HarnessRunOptions } from "@ivin/contracts/session"
import { Deferred, Effect, type Scope } from "effect"
import type { Variables } from "./harness-variables.ts"

// A harness's run options, asked for once, and again once the user's variables change.
export const listedOptions = (
  userVariables: Effect.Effect<Variables>,
  ask: (
    variables: Variables,
  ) => Effect.Effect<{ readonly options: HarnessRunOptions; readonly keep: boolean }>,
  scope: Scope.Scope,
): Effect.Effect<HarnessRunOptions> => {
  let listed: { readonly key: string; readonly options: HarnessRunOptions } | null = null
  let asking: {
    readonly key: string
    readonly answer: Deferred.Deferred<HarnessRunOptions>
  } | null = null
  return Effect.flatMap(userVariables, (variables) => {
    const key = JSON.stringify(variables)
    if (listed?.key === key) return Effect.succeed(listed.options)
    if (asking?.key === key) return Deferred.await(asking.answer)
    const own = { key, answer: Deferred.makeUnsafe<HarnessRunOptions>() }
    asking = own
    return ask(variables).pipe(
      Effect.map(({ options, keep }) => {
        // An answer overtaken by a newer question was given with variables no longer set.
        if (keep && asking === own) listed = { key, options }
        return options
      }),
      Effect.onExit((exit) =>
        Effect.sync(() => {
          if (asking === own) asking = null
          Deferred.doneUnsafe(own.answer, exit)
        }),
      ),
      Effect.forkIn(scope),
      Effect.andThen(Deferred.await(own.answer)),
    )
  })
}
