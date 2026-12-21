import { Context, Effect, Layer } from "effect"

// The sessions each session's agent may send to without asking; kept in memory, so a restart asks again.
export class SessionMessageGrants extends Context.Service<
  SessionMessageGrants,
  {
    readonly has: (fromSessionId: string, toSessionId: string) => Effect.Effect<boolean>
    readonly grant: (fromSessionId: string, toSessionId: string) => Effect.Effect<void>
    readonly forget: (sessionId: string) => Effect.Effect<void>
  }
>()("ivin/server/SessionMessageGrants") {}

export const layerSessionMessageGrants = Layer.sync(SessionMessageGrants)(() => {
  const grants = new Map<string, Set<string>>()
  return {
    has: (from, to) => Effect.sync(() => grants.get(from)?.has(to) ?? false),
    grant: (from, to) =>
      Effect.sync(() => {
        const granted = grants.get(from) ?? new Set<string>()
        granted.add(to)
        grants.set(from, granted)
      }),
    forget: (sessionId) => Effect.sync(() => grants.delete(sessionId)),
  }
})
