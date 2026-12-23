import { SessionNotFound, SessionOutOfReach } from "@ivin/contracts/session"
import { Effect } from "effect"
import { createSession } from "./create-session.ts"
import { openChildTab } from "./open-child-tab.ts"
import { SessionStore } from "./session-store.ts"

// The child the user creates, who writes its first message in its composer.
export const createBlankChild = (projectPath: string, parentSessionId: string) =>
  Effect.gen(function* () {
    const parent = yield* (yield* SessionStore).findById(parentSessionId)
    if (parent === null) return yield* new SessionNotFound({ sessionId: parentSessionId })
    if (parent.projectPath !== projectPath)
      return yield* new SessionOutOfReach({ sessionId: parentSessionId, reason: "otherProject" })
    if (parent.archivedAt !== null)
      return yield* new SessionOutOfReach({ sessionId: parentSessionId, reason: "archived" })
    const child = yield* createSession(projectPath, { parentSessionId })
    yield* openChildTab(child, parentSessionId)
    return child
  }).pipe(Effect.uninterruptible)
