import { Context, type Effect, type Stream } from "effect"

export interface AppFolder {
  readonly dir: string
  readonly path: string
  // The text of its app.json, null when it has none.
  readonly manifest: string | null
}

export interface InstallState {
  // Hash of pnpm-lock.yaml, or a fixed word when there is none.
  readonly lock: string
  readonly installed: string | null
}

export interface MiniAppFilesService {
  // `~/.ivin/apps`.
  readonly userRoot: string
  readonly appsIn: (root: string) => Effect.Effect<ReadonlyArray<AppFolder>>
  readonly manifestOf: (folder: string) => Effect.Effect<string | null>
  readonly isFolder: (folder: string) => Effect.Effect<boolean>
  // Hash of the files git lists for the folder (tracked, and untracked but not ignored), or of all its files outside git,
  // less the top-level `node_modules/` and `dist/`; null when the folder is gone.
  readonly hash: (folder: string) => Effect.Effect<string | null>
  // The names of the mini-app folders under `root` that changed, once per burst.
  // `onReady` is called once the watcher is open: a change before it is not announced.
  readonly changes: (root: string, onReady?: () => void) => Stream.Stream<string>
  readonly manifestChanges: (folder: string) => Stream.Stream<void>
  // Null when the folder has no package.json.
  readonly installState: (folder: string) => Effect.Effect<InstallState | null>
  readonly markInstalled: (folder: string, lock: string) => Effect.Effect<void>
}

// Null when the server has no mini-apps folder: none is found or run.
export const MiniAppFiles = Context.Reference<MiniAppFilesService | null>(
  "ivin/server/MiniAppFiles",
  { defaultValue: () => null },
)
