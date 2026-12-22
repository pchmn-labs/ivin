import { Context, Data, type Effect } from "effect"

export class FileNotCopied extends Data.TaggedError("FileNotCopied")<{
  readonly path: string
  readonly cause: unknown
}> {}

export class FolderNotRead extends Data.TaggedError("FolderNotRead")<{
  readonly path: string
  readonly cause: unknown
}> {}

export class FolderNotRemoved extends Data.TaggedError("FolderNotRemoved")<{
  readonly path: string
  readonly cause: unknown
}> {}

export class FileNotRead extends Data.TaggedError("FileNotRead")<{
  readonly path: string
  readonly cause: unknown
}> {}

export class WorkingFolders extends Context.Service<
  WorkingFolders,
  {
    readonly exists: (path: string) => Effect.Effect<boolean>
    // Symlinks resolved; null when nothing is there or it is no folder.
    readonly realFolder: (path: string) => Effect.Effect<string | null>
    // The names in the folder; none when it is gone.
    readonly entries: (path: string) => Effect.Effect<readonly string[]>
    // Every file under the folder's entries other than `skipped`, relative to it; links not followed.
    readonly filesOutside: (
      path: string,
      skipped: ReadonlySet<string>,
    ) => Effect.Effect<readonly string[], FolderNotRead>
    // Epoch milliseconds of each file's last change; null for one that is not on disk.
    readonly changeTimes: (
      folder: string,
      files: readonly string[],
    ) => Effect.Effect<readonly (number | null)[]>
    // Null when the file is gone.
    readonly read: (path: string) => Effect.Effect<string | null, FileNotRead>
    // Replaces the file; a failure to write it is not an error.
    readonly write: (path: string, content: string) => Effect.Effect<void>
    // Creates the missing folders above `to`; a file already at `to` is kept.
    readonly copyKeepingExisting: (from: string, to: string) => Effect.Effect<void, FileNotCopied>
    // The folder and what is in it; no-op when it is gone.
    readonly remove: (path: string) => Effect.Effect<void, FolderNotRemoved>
    // False when it is gone, holds anything or is no folder.
    readonly removeIfEmpty: (path: string) => Effect.Effect<boolean, FolderNotRemoved>
  }
>()("ivin/server/WorkingFolders") {}
