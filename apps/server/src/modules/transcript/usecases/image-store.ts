import type { DeletedImages, ImageData, ImageSpace } from "@ivin/contracts/transcript"
import { type Cause, Context, type Effect } from "effect"

type StoredImageSpace = Omit<ImageSpace, "files">

// A null field takes every image; deleted images are never taken.
export interface StoredImageSelection {
  readonly sentBefore: number | null
  readonly exceptSessions: readonly string[] | null
}

export class ImageStore extends Context.Service<
  ImageStore,
  {
    readonly save: (
      sessionId: string,
      sentAt: number,
      images: readonly ImageData[],
    ) => Effect.Effect<void>
    readonly uncompressed: (sessionId: string) => Effect.Effect<readonly string[]>
    // A failure leaves the file as it was.
    readonly compress: (
      sessionId: string,
      imageId: string,
    ) => Effect.Effect<void, Cause.UnknownError>
    // Made from the image when it has none; false for an image with no thumbnail, such as a GIF.
    readonly thumbnail: (
      sessionId: string,
      imageId: string,
    ) => Effect.Effect<boolean, Cause.UnknownError>
    readonly space: (selection: StoredImageSelection) => Effect.Effect<StoredImageSpace>
    readonly remove: (
      selection: StoredImageSelection,
    ) => Effect.Effect<Omit<DeletedImages, "files">>
    readonly removeSession: (sessionId: string) => Effect.Effect<void>
  }
>()("ivin/server/ImageStore") {}
