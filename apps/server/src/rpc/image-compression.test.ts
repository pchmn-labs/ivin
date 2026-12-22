import { ProjectRpcs } from "@ivin/contracts/project"
import { SessionRpcs } from "@ivin/contracts/session"
import { TabRpcs } from "@ivin/contracts/tab"
import { type HarnessOutput, type ImageData, TranscriptRpcs } from "@ivin/contracts/transcript"
import { Effect, Layer } from "effect"
import { existsSync, mkdtempSync, readFileSync, readdirSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import type { DatabaseSync } from "node:sqlite"
import { expect, test } from "vitest"
import { ImageCompression } from "../modules/tab/usecases/image-compression.ts"
import { projectHandlers } from "./handlers/project.ts"
import { sessionHandlers } from "./handlers/session.ts"
import { layerTabServices, tabHandlers } from "./handlers/tab.ts"
import { transcriptHandlers } from "./handlers/transcript.ts"
import { photoLikePng } from "./test-png.ts"
import { type ClientOf, newDatabase, testServerFor } from "./test-server.ts"

const ImageCompressionRpcs = ProjectRpcs.merge(SessionRpcs, TabRpcs, TranscriptRpcs)
type Client = ClientOf<typeof ImageCompressionRpcs>
const { withServer: serve } = testServerFor(
  ImageCompressionRpcs,
  Layer.mergeAll(projectHandlers, sessionHandlers, tabHandlers, transcriptHandlers),
  layerTabServices,
)

const turn: readonly HarnessOutput[] = [
  { type: "status", status: "running", raw: null },
  { type: "status", status: "idle", raw: null },
]

const png = photoLikePng(256, 256)
const screenshot: ImageData = {
  id: "i1",
  number: 1,
  mediaType: "image/png",
  base64: png.toString("base64"),
}
const undecodable: ImageData = {
  id: "i2",
  number: 1,
  mediaType: "image/png",
  base64: "iVBORw0KGgoAAAANSUhEUg==",
}

const withServer = <A, E>(
  db: DatabaseSync,
  folder: string,
  use: (client: Client) => Effect.Effect<A, E, ImageCompression>,
) => serve(use, { db, imageFolder: folder, turns: [turn], scripted: { cycle: true } })

const sessionWithImage = (client: Client, image: ImageData) =>
  Effect.gen(function* () {
    const session = yield* client["session.create"]({ projectPath: "/p" })
    yield* client["tab.open"]({ sessionId: session.id })
    yield* client["session.sendMessage"]({
      sessionId: session.id,
      messageId: `m-${image.id}`,
      text: "[Image #1]",
      images: [image],
    })
    return session.id
  })

const closeTab = (client: Client, sessionId: string) =>
  Effect.gen(function* () {
    const tabs = yield* client["tab.close"]({ sessionId })
    yield* (yield* ImageCompression).settled
    return tabs
  })

const imageOfTranscript = (client: Client, sessionId: string) =>
  client["transcript.getItems"]({ sessionId, position: null, before: 100, after: 0 }).pipe(
    Effect.map((page) => {
      const message = page.items.find((item) => item.type === "message")
      return message?.type === "message" ? message.images[0] : undefined
    }),
  )

test(
  "closing a session's last tab replaces its PNG with a smaller WebP that its image reference reaches",
  { timeout: 10_000 },
  async () => {
    const folder = mkdtempSync(join(tmpdir(), "ivin-images-"))
    const { sessionId, image, listed } = await withServer(newDatabase(), folder, (client) =>
      Effect.gen(function* () {
        yield* client["project.open"]({ path: "/p" })
        const sessionId = yield* sessionWithImage(client, screenshot)
        yield* closeTab(client, sessionId)
        return {
          sessionId,
          image: yield* imageOfTranscript(client, sessionId),
          listed: yield* client["transcript.listImages"]({ sessionId }),
        }
      }),
    )

    expect(image).toMatchObject({ id: "i1", mediaType: "image/webp" })
    expect(listed[0]?.mediaType).toBe("image/webp")
    expect(readdirSync(join(folder, sessionId))).toContain("i1.webp")
    expect(existsSync(join(folder, sessionId, "i1.png"))).toBe(false)
    const stored = readFileSync(join(folder, sessionId, "i1.webp"))
    expect(stored.subarray(0, 4).toString("ascii")).toBe("RIFF")
    expect(stored.subarray(8, 12).toString("ascii")).toBe("WEBP")
    expect(stored.byteLength).toBeLessThan(png.byteLength)
  },
)

test(
  "closing one tab leaves the images of a session whose tab is still open as they were",
  { timeout: 10_000 },
  async () => {
    const folder = mkdtempSync(join(tmpdir(), "ivin-images-"))
    const { open, image } = await withServer(newDatabase(), folder, (client) =>
      Effect.gen(function* () {
        yield* client["project.open"]({ path: "/p" })
        const open = yield* sessionWithImage(client, screenshot)
        const closed = yield* sessionWithImage(client, { ...screenshot, id: "i3" })
        yield* closeTab(client, closed)
        return { open, image: yield* imageOfTranscript(client, open) }
      }),
    )

    expect(image?.mediaType).toBe("image/png")
    expect(readFileSync(join(folder, open, "i1.png"))).toEqual(png)
  },
)

test(
  "an image that cannot be decoded is left as it was, and its tab still closes",
  { timeout: 10_000 },
  async () => {
    const folder = mkdtempSync(join(tmpdir(), "ivin-images-"))
    const db = newDatabase()
    const { sessionId, tabs } = await withServer(db, folder, (client) =>
      Effect.gen(function* () {
        yield* client["project.open"]({ path: "/p" })
        const sessionId = yield* sessionWithImage(client, undecodable)
        return { sessionId, tabs: yield* closeTab(client, sessionId) }
      }),
    )

    expect(tabs.tabs).toEqual([])
    expect(readFileSync(join(folder, sessionId, "i2.png")).toString("base64")).toBe(
      undecodable.base64,
    )
    expect(existsSync(join(folder, sessionId, "i2.webp"))).toBe(false)
    expect(db.prepare("SELECT compressed_media_type FROM images").get()).toEqual({
      compressed_media_type: null,
    })
  },
)
