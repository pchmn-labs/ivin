import type { Session } from "@ivin/contracts/session"
import { Effect } from "effect"
import { SessionRuns } from "./session-runs.ts"
import { SessionStore } from "./session-store.ts"
import { SessionTabs } from "./session-tabs.ts"

export interface SessionActivity {
  readonly session: Session
  readonly tabOpen: boolean
  readonly agentRunning: boolean
}

// Every stored session of every project, and `others`, gone from the store.
export const sessionActivities = (others: readonly Session[] = []) =>
  Effect.gen(function* () {
    const sessions = [...(yield* (yield* SessionStore).listAll), ...others]
    const tabs = yield* SessionTabs
    const open = new Set<string>()
    for (const path of new Set(sessions.map((session) => session.projectPath)))
      for (const id of yield* tabs.openSessionIds(path)) open.add(id)
    const runs = yield* SessionRuns
    return yield* Effect.forEach(sessions, (session) =>
      runs.isRunning(session.id).pipe(
        Effect.map((agentRunning): SessionActivity => ({
          session,
          tabOpen: open.has(session.id),
          agentRunning,
        })),
      ),
    )
  })
