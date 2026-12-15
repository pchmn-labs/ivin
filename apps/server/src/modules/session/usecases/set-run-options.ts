import {
  HarnessNotInstalled,
  type RunOptions,
  RunOptionNotOffered,
  SessionNotFound,
} from "@ivin/contracts/session"
import { Harnesses } from "@ivin/harness"
import { Effect } from "effect"
import {
  runOptionChanges,
  runOptionsOf,
  sameRunOptions,
  unofferedChange,
} from "../rules/run-options.ts"
import { SessionFeed } from "./session-feed.ts"
import { SessionRuns } from "./session-runs.ts"
import { SessionStore } from "./session-store.ts"

export const setRunOptions = (sessionId: string, requested: Partial<RunOptions>) =>
  Effect.gen(function* () {
    const store = yield* SessionStore
    const runs = yield* SessionRuns
    const feed = yield* SessionFeed
    const found = yield* store.findById(sessionId)
    if (!found) return yield* new SessionNotFound({ sessionId })
    const provider = (yield* Harnesses).of(found.harness)
    if (provider === null) {
      return yield* new HarnessNotInstalled({ sessionId, harness: found.harness, program: null })
    }
    const offered = yield* provider.runOptions
    const changes = runOptionChanges(found, requested, offered)
    const unoffered = unofferedChange(changes, offered)
    if (unoffered) {
      return yield* new RunOptionNotOffered({ option: unoffered.option, value: unoffered.to })
    }
    if (changes.length > 0) {
      const written = yield* runs.exclusive(
        sessionId,
        Effect.gen(function* () {
          // Checked against what the session was: a harness picked meanwhile, even the same one again, reset it.
          const current = yield* store.findById(sessionId)
          if (
            current?.harness !== found.harness ||
            !sameRunOptions(runOptionsOf(current), runOptionsOf(found))
          )
            return false
          yield* store.setRunOptions(sessionId, { ...runOptionsOf(found), ...requested })
          return true
        }),
      )
      if (!written) {
        const [first] = changes
        return yield* new RunOptionNotOffered({ option: first!.option, value: first!.to })
      }
    }
    if (found.relaunchFailure !== null) yield* store.setRelaunchFailure(sessionId, null)
    const session = (yield* store.findById(sessionId)) ?? found
    if (found.started) {
      yield* Effect.forEach(changes, (change) =>
        runs.record(session, { type: "run_option", ...change, raw: null }),
      )
    }
    yield* feed.publish(sessionId)
    return session
  })
