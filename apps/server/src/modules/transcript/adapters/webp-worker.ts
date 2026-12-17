import { parentPort } from "node:worker_threads"
import { type ThumbnailSourceType, toThumbnail, toWebp } from "./webp-codec.ts"
import type { DecodableMediaType } from "./webp-codec.ts"

export type WebpTask =
  | {
      readonly id: number
      readonly task: "compress"
      readonly bytes: Uint8Array
      readonly mediaType: DecodableMediaType
    }
  | {
      readonly id: number
      readonly task: "thumbnail"
      readonly bytes: Uint8Array
      readonly mediaType: ThumbnailSourceType
    }

export type WebpResult =
  | { readonly id: number; readonly bytes: Uint8Array }
  | { readonly id: number; readonly error: string }

const run = (message: WebpTask) =>
  message.task === "thumbnail"
    ? toThumbnail(message.bytes, message.mediaType)
    : toWebp(message.bytes, message.mediaType)

// One at a time: two large screenshots decoded together would double the worker's memory.
let queue: Promise<unknown> = Promise.resolve()

parentPort?.on("message", (message: WebpTask) => {
  queue = queue
    .then(() => run(message))
    .then(
      (bytes) =>
        parentPort?.postMessage({ id: message.id, bytes } satisfies WebpResult, [bytes.buffer]),
      (error: unknown) =>
        parentPort?.postMessage({ id: message.id, error: String(error) } satisfies WebpResult),
    )
})
