import type { SessionNotFound, WorkingFolderDeleted } from "@ivin/contracts/session"
import { Context, type Effect, type Stream } from "effect"

export class LanguageServerFiles extends Context.Service<
  LanguageServerFiles,
  {
    // The real path of a file as the file view names it, and the real path of the session's working folder.
    readonly locate: (
      sessionId: string,
      path: string,
    ) => Effect.Effect<
      { readonly file: string; readonly workingFolder: string },
      SessionNotFound | WorkingFolderDeleted
    >
    // Batches of absolute paths changed under `root`, while it is read.
    readonly changes: (root: string) => Stream.Stream<readonly string[]>
  }
>()("ivin/server/LanguageServerFiles") {}
