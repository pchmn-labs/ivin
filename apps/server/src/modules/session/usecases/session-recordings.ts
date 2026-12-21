import { Context, Effect } from "effect"

export interface SessionRecordingsService {
  // Written in the background: a run never waits on the disk.
  readonly append: (sessionId: string, line: string) => void
  // Before a run starts: deletes the recordings of the least recently active sessions past the folder's limit.
  readonly prune: Effect.Effect<void>
  // Null when the session has no recording.
  readonly find: (sessionId: string) => Effect.Effect<string | null>
  readonly remove: (sessionId: string) => Effect.Effect<void>
}

// What each session's harness exchanged with its agent, before decoding, for debugging only.
// The default records nothing, for a test or a server that keeps no recordings.
export const SessionRecordings = Context.Reference<SessionRecordingsService>(
  "ivin/server/SessionRecordings",
  {
    defaultValue: () => ({
      append: () => {},
      prune: Effect.void,
      find: () => Effect.succeed(null),
      remove: () => Effect.void,
    }),
  },
)
