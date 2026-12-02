import { Context, type Effect } from "effect"

export class WorkingFolders extends Context.Service<
  WorkingFolders,
  {
    readonly exists: (path: string) => Effect.Effect<boolean>
    // Symlinks resolved; null when nothing is there or it is no folder.
    readonly realFolder: (path: string) => Effect.Effect<string | null>
    // The names in the folder; none when it is gone.
    readonly entries: (path: string) => Effect.Effect<readonly string[]>
    // Replaces the file; a failure to write it is not an error.
    readonly write: (path: string, content: string) => Effect.Effect<void>
    // The folder and what is in it; no-op when it is gone.
    readonly remove: (path: string) => Effect.Effect<void>
  }
>()("ivin/server/WorkingFolders") {}
