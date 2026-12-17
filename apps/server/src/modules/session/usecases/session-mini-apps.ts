import { Context, Effect } from "effect"

export interface SessionMiniAppsService {
  readonly stopEdits: (sessionId: string) => Effect.Effect<void>
  // Stops the session's edit-mode runs whose folder is not inside `folder`.
  readonly stopEditsOutside: (sessionId: string, folder: string) => Effect.Effect<void>
}

// Nothing runs when the server has no mini-apps.
export const SessionMiniApps = Context.Reference<SessionMiniAppsService>(
  "ivin/server/SessionMiniApps",
  {
    defaultValue: () => ({
      stopEdits: () => Effect.void,
      stopEditsOutside: () => Effect.void,
    }),
  },
)
