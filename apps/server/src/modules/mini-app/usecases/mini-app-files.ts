import { Context, type Effect, type Stream } from "effect"

export interface AppFolder {
  readonly dir: string
  readonly path: string
  // The text of its app.json, null when it has none.
  readonly manifest: string | null
}

export interface InstallState {
  // Hash of pnpm-lock.yaml, null when there is none.
  readonly lock: string | null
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
  // The mini-app folders under `root` that changed, once per burst, with their new hash.
  // `onReady` is called once the watcher is open: a change before it is not announced.
  readonly changes: (
    root: string,
    onReady?: () => void,
  ) => Stream.Stream<{ readonly name: string; readonly hash: string | null }>
  readonly manifestChanges: (folder: string) => Stream.Stream<void>
  // Null when the folder has no package.json.
  readonly installState: (folder: string) => Effect.Effect<InstallState | null>
  readonly markInstalled: (folder: string, lock: string) => Effect.Effect<void>
  // The run's own folder for its data, outside `folder` so a write leaves its hash alone; made when missing.
  readonly dataFolder: (folder: string) => Effect.Effect<string>
  readonly lastPort: (folder: string) => Effect.Effect<number | null>
  readonly keepPort: (folder: string, port: number) => Effect.Effect<void>
  // Removes the data and port of each run whose folder has been missing for a week at `now`.
  readonly removeDataOfGoneFolders: (now: number) => Effect.Effect<void>
}

// Null when the server has no mini-apps folder: none is found or run.
export const MiniAppFiles = Context.Reference<MiniAppFilesService | null>(
  "ivin/server/MiniAppFiles",
  { defaultValue: () => null },
)
