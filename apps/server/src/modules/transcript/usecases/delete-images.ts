import { Effect } from "effect"
import { AttachedFileStore } from "./attached-file-store.ts"
import { imageSelection } from "./image-selection.ts"
import { ImageStore } from "./image-store.ts"

export const deleteImages = (selection: Parameters<typeof imageSelection>[0]) =>
  Effect.gen(function* () {
    const stored = yield* imageSelection(selection)
    // Files first: a failure after the images went would hide which messages lost one.
    const files = yield* (yield* AttachedFileStore).remove(stored)
    const images = yield* (yield* ImageStore).remove(stored)
    return { ...images, files: files.files, bytes: images.bytes + files.bytes }
  })
