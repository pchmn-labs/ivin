import type { Session } from "@ivin/contracts/session"
import { Context, type Effect } from "effect"

export class SessionTabs extends Context.Service<
  SessionTabs,
  {
    // Selects the next tab when the session's was selected; no-op when the session has none.
    readonly remove: (sessionId: string) => Effect.Effect<void>
    // In its parent's tab group. Leaves the selection; at the end when the parent has no tab, no-op when the session has one.
    readonly openAfterParent: (
      session: Pick<Session, "id" | "projectPath">,
      parent: Pick<Session, "id" | "title">,
      descendants: ReadonlySet<string>,
    ) => Effect.Effect<void>
    readonly openSessionIds: (projectPath: string) => Effect.Effect<readonly string[]>
  }
>()("ivin/server/SessionTabs") {}
