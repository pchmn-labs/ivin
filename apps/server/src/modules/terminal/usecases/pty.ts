import { Context, Data, type Effect } from "effect"

export class PtySpawnFailed extends Data.TaggedError("PtySpawnFailed")<{
  readonly message: string
}> {}

export interface PtyOptions {
  readonly command: string
  readonly args: readonly string[]
  readonly cwd: string
  readonly env: Record<string, string>
  readonly cols: number
  readonly rows: number
}

export interface PtyListeners {
  readonly onData: (data: string) => void
  // `code` is null when a signal ended the process.
  readonly onExit: (code: number | null) => void
}

export interface PtyProcess {
  readonly write: (data: string) => Effect.Effect<void>
  readonly resize: (cols: number, rows: number) => Effect.Effect<void>
  // Name of the process in the terminal's foreground.
  readonly foreground: Effect.Effect<string>
  // Hangs up the process group, then kills what is left after a short grace.
  readonly kill: Effect.Effect<void>
}

export class Pty extends Context.Service<
  Pty,
  {
    readonly spawn: (
      options: PtyOptions,
      listeners: PtyListeners,
    ) => Effect.Effect<PtyProcess, PtySpawnFailed>
  }
>()("ivin/server/Pty") {}
