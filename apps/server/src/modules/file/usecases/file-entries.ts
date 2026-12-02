import { Context, Data, type Effect } from "effect"

export class EntryUnchanged extends Data.TaggedError("EntryUnchanged")<{
  readonly reason: "exists" | "missing" | "unwritable"
}> {}

// Absolute paths. None of them replaces a target that exists, and `move` and `copy` fail with
// `missing` when `from` or the folder of `to` is gone.
export class FileEntries extends Context.Service<
  FileEntries,
  {
    readonly createFile: (path: string) => Effect.Effect<void, EntryUnchanged>
    readonly createFolder: (path: string) => Effect.Effect<void, EntryUnchanged>
    readonly move: (from: string, to: string) => Effect.Effect<void, EntryUnchanged>
    readonly copy: (from: string, to: string) => Effect.Effect<void, EntryUnchanged>
  }
>()("ivin/server/FileEntries") {}
