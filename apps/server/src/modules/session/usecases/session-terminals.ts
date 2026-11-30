import { Context, type Effect } from "effect"

export class SessionTerminals extends Context.Service<
  SessionTerminals,
  {
    readonly closeAll: (sessionId: string) => Effect.Effect<void>
    // Closes the session's terminals opened in another folder than `folder`.
    readonly closeOutside: (sessionId: string, folder: string) => Effect.Effect<void>
  }
>()("ivin/server/SessionTerminals") {}
