import { existsSync } from "node:fs"
import { join } from "node:path"
import { Worker } from "node:worker_threads"
import type { DecodableMediaType, ThumbnailSourceType } from "./webp-codec.ts"
import { exceedsPixelLimit } from "../rules/image-size.ts"
import type { WebpResult, WebpTask } from "./webp-worker.ts"

const DECODABLE: readonly string[] = ["image/png", "image/jpeg"] satisfies DecodableMediaType[]
const THUMBNAIL_SOURCES: readonly string[] = [
  "image/png",
  "image/jpeg",
  "image/webp",
] satisfies ThumbnailSourceType[]

// The worker compiles its codecs when it starts, so it stays a while for the next image.
const IDLE_MS = 30_000

export const isDecodable = (mediaType: string): mediaType is DecodableMediaType =>
  DECODABLE.includes(mediaType)

export const isThumbnailSource = (mediaType: string): mediaType is ThumbnailSourceType =>
  THUMBNAIL_SOURCES.includes(mediaType)

// Packaged, the worker and its codecs sit unpacked beside the asar (`electron-builder.yml`), where a worker can read them.
const workerFile = () => {
  const bundled = join(
    import.meta.dirname.replace(/app\.asar(?=[/\\])/, "app.asar.unpacked"),
    "webp-worker.js",
  )
  return existsSync(bundled) ? bundled : join(import.meta.dirname, "webp-worker.ts")
}

export class ImageTooLarge extends Error {}

type Pending = { resolve: (bytes: Uint8Array) => void; reject: (error: Error) => void }

let worker: Worker | null = null
let idle: NodeJS.Timeout | undefined
let nextId = 0
const pending = new Map<number, Pending>()

const failAll = (error: Error) => {
  for (const { reject } of pending.values()) reject(error)
  pending.clear()
}

const started = () => {
  if (worker) return worker
  const created = new Worker(workerFile(), {
    resourceLimits: { maxOldGenerationSizeMb: 512 },
  })
  created.on("message", (result: WebpResult) => {
    const waiting = pending.get(result.id)
    pending.delete(result.id)
    if ("error" in result) waiting?.reject(new Error(result.error))
    else waiting?.resolve(result.bytes)
    if (pending.size > 0) return
    // An idle worker must not keep the server running.
    created.unref()
    idle = setTimeout(() => {
      if (worker === created) worker = null
      void created.terminate()
    }, IDLE_MS)
    idle.unref()
  })
  created.on("error", (error) => {
    if (worker === created) worker = null
    failAll(error)
  })
  created.on("exit", (code) => {
    if (worker !== created) return
    worker = null
    failAll(new Error(`the WebP worker exited with code ${code}`))
  })
  worker = created
  return created
}

const runOffThread = (task: Omit<WebpTask, "id">) =>
  new Promise<Uint8Array>((resolve, reject) => {
    if (exceedsPixelLimit(task.bytes, task.mediaType)) return reject(new ImageTooLarge())
    clearTimeout(idle)
    const id = nextId++
    pending.set(id, { resolve, reject })
    const running = started()
    running.ref()
    running.postMessage({ ...task, id })
  })

export const toWebpOffThread = (bytes: Uint8Array, mediaType: DecodableMediaType) =>
  runOffThread({ task: "compress", bytes, mediaType })

export const toThumbnailOffThread = (bytes: Uint8Array, mediaType: ThumbnailSourceType) =>
  runOffThread({ task: "thumbnail", bytes, mediaType })
