import type { AttachedFileRefused } from "@ivin/contracts/transcript"
import { Context, type Effect } from "effect"
import type { StoredImageSelection } from "./image-store.ts"

export interface AttachedFileSpace {
  readonly files: number
  readonly bytes: number
}

export class AttachedFileStore extends Context.Service<
  AttachedFileStore,
  {
    // The copy is named after the source's base name, under a folder of the session.
    readonly copy: (
      sessionId: string,
      sourcePath: string,
    ) => Effect.Effect<{ readonly path: string; readonly bytes: number }, AttachedFileRefused>
    // A copy is selected by the time it was made and by its session.
    readonly space: (selection: StoredImageSelection) => Effect.Effect<AttachedFileSpace>
    readonly remove: (selection: StoredImageSelection) => Effect.Effect<AttachedFileSpace>
    readonly removeSession: (sessionId: string) => Effect.Effect<void>
    readonly discard: (path: string) => Effect.Effect<void>
  }
>()("ivin/server/AttachedFileStore") {}
