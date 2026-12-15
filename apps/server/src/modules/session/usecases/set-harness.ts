import type { Harness } from "@ivin/contracts/harness"
import { SessionAlreadyStarted, SessionNotFound } from "@ivin/contracts/session"
import { Effect } from "effect"
import { installedProvider, newSessionRunOptionsOf } from "./session-harness.ts"
import { SessionFeed } from "./session-feed.ts"
import { SessionRuns } from "./session-runs.ts"
import { SessionStore } from "./session-store.ts"

export const setHarness = (sessionId: string, harness: Harness) =>
  Effect.gen(function* () {
    const store = yield* SessionStore
    const found = yield* store.findById(sessionId)
    if (!found) return yield* new SessionNotFound({ sessionId })
    if (found.harness === harness) return found
    if (found.started) return yield* new SessionAlreadyStarted({ sessionId })
    const provider = yield* installedProvider({ id: sessionId, harness })
    const options = yield* newSessionRunOptionsOf(found.projectPath, provider)
    // Under the session's lock: a first message sent while the harness answered has started it.
    yield* (yield* SessionRuns).exclusive(
      sessionId,
      Effect.gen(function* () {
        const current = yield* store.findById(sessionId)
        if (!current) return yield* new SessionNotFound({ sessionId })
        if (current.started) return yield* new SessionAlreadyStarted({ sessionId })
        yield* store.setHarness(sessionId, harness, options)
      }),
    )
    yield* (yield* SessionFeed).publish(sessionId)
    return (yield* store.findById(sessionId)) ?? found
  })
