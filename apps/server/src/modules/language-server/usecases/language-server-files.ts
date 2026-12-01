import type { SessionNotFound, WorkingFolderDeleted } from "@ivin/contracts/session"
import { Context, type Effect, type Stream } from "effect"

export interface ChangedPath {
  readonly path: string
  readonly deleted: boolean
}

export class LanguageServerFiles extends Context.Service<
  LanguageServerFiles,
  {
    // The real path of a file as the file view names it, and of the folder its path is relative to:
    // a workspace's project folder, or the session's working folder.
    readonly locate: (
      sessionId: string,
      path: string,
    ) => Effect.Effect<
      { readonly file: string; readonly root: string },
      SessionNotFound | WorkingFolderDeleted
    >
    // Batches of paths changed under `root`, while it is read; `deleted` when the path is gone.
    readonly changes: (root: string) => Stream.Stream<readonly ChangedPath[]>
  }
>()("ivin/server/LanguageServerFiles") {}
