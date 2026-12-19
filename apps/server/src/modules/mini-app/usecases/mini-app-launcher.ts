import { Context, Data, type Effect } from "effect"

export class MiniAppSpawnFailed extends Data.TaggedError("MiniAppSpawnFailed")<{
  readonly message: string
}> {}

export interface MiniAppListeners {
  readonly onData: (text: string) => void
  // Called once, whether the process died, was killed or failed after starting.
  readonly onExit: (code: number | null) => void
}

export interface MiniAppProcess {
  // Stops the process and its children: SIGTERM, then SIGKILL after a grace.
  readonly kill: Effect.Effect<void>
}

export interface MiniAppInstall extends MiniAppProcess {
  readonly done: Effect.Effect<boolean>
}

export interface MiniAppLauncherService {
  readonly spawn: (
    command: string,
    cwd: string,
    port: number,
    listeners: MiniAppListeners,
    // Added to the process's environment, such as the channel's socket and token.
    env: Readonly<Record<string, string>>,
  ) => Effect.Effect<MiniAppProcess, MiniAppSpawnFailed>
  // `preferred` when it is free, else any free port.
  readonly freePort: (preferred: number | null) => Effect.Effect<number>
  readonly portAccepts: (port: number) => Effect.Effect<boolean>
  // Starts `pnpm install` in the folder: `done` is false when it failed, `kill` stops it.
  readonly install: (
    folder: string,
    onOutput: (text: string) => void,
  ) => Effect.Effect<MiniAppInstall>
}

// Null when the server runs no mini-app process.
export const MiniAppLauncher = Context.Reference<MiniAppLauncherService | null>(
  "ivin/server/MiniAppLauncher",
  { defaultValue: () => null },
)
