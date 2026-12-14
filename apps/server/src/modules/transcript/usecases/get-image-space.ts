import { Effect } from "effect"
import { AttachedFileStore } from "./attached-file-store.ts"
import { imageSelection } from "./image-selection.ts"
import { ImageStore } from "./image-store.ts"

export const getImageSpace = (selection: Parameters<typeof imageSelection>[0]) =>
  Effect.gen(function* () {
    const stored = yield* imageSelection(selection)
    const images = yield* (yield* ImageStore).space(stored)
    const files = yield* (yield* AttachedFileStore).space(stored)
    return { ...images, files: files.files, bytes: images.bytes + files.bytes }
  })
