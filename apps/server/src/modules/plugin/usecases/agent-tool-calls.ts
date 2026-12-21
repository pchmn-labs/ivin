import { Deferred, Effect } from "effect"

// Ties the approvals a handler asks for to the agent tool call it runs in, by a token the call hands the handler.
export const makeAgentToolCalls = Effect.sync(() => {
  const cancels = new Map<string, Deferred.Deferred<void>>()

  const run = <A, E, R>(use: (call: string) => Effect.Effect<A, E, R>) =>
    Effect.gen(function* () {
      const call = crypto.randomUUID()
      const cancelled = yield* Deferred.make<void>()
      cancels.set(call, cancelled)
      return yield* use(call).pipe(
        Effect.onInterrupt(() => Deferred.succeed(cancelled, undefined)),
        Effect.ensuring(Effect.sync(() => cancels.delete(call))),
      )
    })

  // Null once the call is cancelled; a token of no running call leaves the approval as it is.
  const untilCancelled = <E, R>(call: unknown, ask: Effect.Effect<string | null, E, R>) => {
    const cancelled = typeof call === "string" ? cancels.get(call) : undefined
    return cancelled === undefined
      ? ask
      : Effect.raceFirst(ask, Deferred.await(cancelled).pipe(Effect.as(null)))
  }

  return { run, untilCancelled }
})
