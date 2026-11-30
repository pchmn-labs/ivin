import { Context, Data, type Effect } from "effect"

export class LanguageServerSpawnFailed extends Data.TaggedError("LanguageServerSpawnFailed")<{
  readonly message: string
}> {}

export interface LanguageServerListeners {
  readonly onData: (chunk: Buffer) => void
  readonly onExit: () => void
}

export interface LanguageServerProcess {
  readonly write: (data: Buffer) => Effect.Effect<void>
  // The resident memory in kilobytes, null when it cannot be read.
  readonly memory: Effect.Effect<number | null>
  readonly kill: Effect.Effect<void>
}

export class LanguageServerLauncher extends Context.Service<
  LanguageServerLauncher,
  {
    // Runs `<command> --lsp --stdio` in `cwd`.
    readonly spawn: (
      command: string,
      cwd: string,
      listeners: LanguageServerListeners,
    ) => Effect.Effect<LanguageServerProcess, LanguageServerSpawnFailed>
  }
>()("ivin/server/LanguageServerLauncher") {}
