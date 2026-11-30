import { Context, Data, type Effect } from "effect"

export class LanguageServerSpawnFailed extends Data.TaggedError("LanguageServerSpawnFailed")<{
  readonly message: string
}> {}

export interface LanguageServerListeners {
  readonly onData: (chunk: Buffer) => void
  // Called once, whether the process failed to start, died, or was killed.
  readonly onExit: () => void
}

export interface LanguageServerProcess {
  readonly write: (data: Buffer) => Effect.Effect<void>
  // Resident kilobytes; null when unreadable.
  readonly memory: Effect.Effect<number | null>
  readonly kill: Effect.Effect<void>
}

export class LanguageServerLauncher extends Context.Service<
  LanguageServerLauncher,
  {
    readonly spawn: (
      command: string,
      cwd: string,
      listeners: LanguageServerListeners,
    ) => Effect.Effect<LanguageServerProcess, LanguageServerSpawnFailed>
  }
>()("ivin/server/LanguageServerLauncher") {}
