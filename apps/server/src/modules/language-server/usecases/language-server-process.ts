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
  readonly pid: number
  readonly write: (data: Buffer) => Effect.Effect<void>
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
    // Resident kilobytes by pid; a process that is gone or unreadable is missing.
    readonly memory: (pids: readonly number[]) => Effect.Effect<ReadonlyMap<number, number>>
  }
>()("ivin/server/LanguageServerLauncher") {}
