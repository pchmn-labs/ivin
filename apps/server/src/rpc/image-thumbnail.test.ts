import { SessionRpcs } from "@ivin/contracts/session"
import type { ImageData } from "@ivin/contracts/transcript"
import { Effect } from "effect"
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { expect, test } from "vitest"
import { ImageStore } from "../modules/transcript/usecases/image-store.ts"
import { layerSessionServices, sessionHandlers } from "./handlers/session.ts"
import { photoLikePng } from "./test-png.ts"
import { testServerFor } from "./test-server.ts"

const { withServer } = testServerFor(SessionRpcs, sessionHandlers, layerSessionServices)

const png = photoLikePng(1200, 800)
const sent: ImageData = {
  id: "i1",
  number: 1,
  mediaType: "image/png",
  base64: png.toString("base64"),
}
const gif: ImageData = { id: "i2", number: 2, mediaType: "image/gif", base64: "R0lGOA==" }

// The width and height a WebP file with a lossy (VP8) frame records.
const webpSize = (bytes: Buffer) => ({
  width: bytes.readUInt16LE(26) & 0x3fff,
  height: bytes.readUInt16LE(28) & 0x3fff,
})

test(
  "a sent image gets a small thumbnail file, and one that has none gets it when asked",
  { timeout: 10_000 },
  async () => {
    const folder = mkdtempSync(join(tmpdir(), "ivin-images-"))
    const { sessionId, remade, ofGif } = await withServer(
      (client) =>
        Effect.gen(function* () {
          const session = yield* client["session.create"]({ projectPath: "/p" })
          yield* client["session.sendMessage"]({
            sessionId: session.id,
            messageId: "m1",
            text: "[Image #1] [Image #2]",
            images: [sent, gif],
          })
          const store = yield* ImageStore
          yield* store.thumbnail(session.id, "i1")
          const thumbnail = join(folder, session.id, "i1.thumbnail.webp")
          expect(webpSize(readFileSync(thumbnail))).toEqual({ width: 216, height: 144 })
          // As for an image sent before thumbnails were made.
          rmSync(thumbnail)
          return {
            sessionId: session.id,
            remade: yield* store.thumbnail(session.id, "i1"),
            ofGif: yield* store.thumbnail(session.id, "i2"),
          }
        }),
      { imageFolder: folder },
    )

    expect(remade).toBe(true)
    expect(existsSync(join(folder, sessionId, "i1.thumbnail.webp"))).toBe(true)
    expect(ofGif).toBe(false)
  },
)
