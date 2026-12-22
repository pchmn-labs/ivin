import { Context, type Effect } from "effect"

export class SessionLanguageServers extends Context.Service<
  SessionLanguageServers,
  {
    // Called once the sessions' tabs are closed: a language server only they used stops.
    readonly release: (sessionIds: readonly string[]) => Effect.Effect<void>
  }
>()("ivin/server/SessionLanguageServers") {}
