import type { Session } from "@ivin/contracts/session"
import { Effect } from "effect"
import { ProjectStore } from "../../project/usecases/project-store.ts"
import { descendantsOf } from "../rules/child-creation.ts"
import { SessionFeed } from "./session-feed.ts"
import { SessionStore } from "./session-store.ts"
import { SessionTabs } from "./session-tabs.ts"

// Leaves the selection as it is; no-op when the project is not open.
export const openChildTab = (child: Session, asked: Session) =>
  Effect.gen(function* () {
    const { projects } = yield* (yield* ProjectStore).listOpen
    if (!projects.some(({ path }) => path === child.projectPath)) return
    const sessions = yield* (yield* SessionStore).listByProject(child.projectPath)
    // Before the tab: the window draws a tab only for a session it knows.
    yield* (yield* SessionFeed).publish(child.id)
    // Read again: the approval may have waited while the title changed.
    const parent = sessions.find(({ id }) => id === asked.id) ?? asked
    yield* (yield* SessionTabs).openAfterParent(child, parent, descendantsOf(sessions, parent.id))
  })
