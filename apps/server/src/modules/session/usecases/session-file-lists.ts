import { Context, type Effect } from "effect"

export class SessionFileLists extends Context.Service<
  SessionFileLists,
  {
    // Drops the file lists kept for the session, which no longer shows them.
    readonly forget: (sessionId: string) => Effect.Effect<void>
  }
>()("ivin/server/SessionFileLists") {}
