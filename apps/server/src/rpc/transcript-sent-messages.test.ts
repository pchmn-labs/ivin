import { SessionRpcs } from "@ivin/contracts/session"
import { type HarnessOutput, type ImageData, TranscriptRpcs } from "@ivin/contracts/transcript"
import { Effect, Layer } from "effect"
import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { expect, test } from "vitest"
import { layerSessionServices, sessionHandlers } from "./handlers/session.ts"
import { transcriptHandlers } from "./handlers/transcript.ts"
import { newDatabase, testServerFor } from "./test-server.ts"

const { withServer } = testServerFor(
  SessionRpcs.merge(TranscriptRpcs),
  Layer.mergeAll(sessionHandlers, transcriptHandlers),
  layerSessionServices,
)

const turn: readonly HarnessOutput[] = [
  { type: "status", status: "running", raw: null },
  { type: "status", status: "idle", raw: null },
]

const screenshot: ImageData = {
  id: "i1",
  number: 1,
  mediaType: "image/png",
  base64: "iVBORw0KGgoAAAANSUhEUg==",
}

test("the sent messages of every session of the project list newest first, with their images", async () => {
  const db = newDatabase()
  const listed = await withServer(
    (client) =>
      Effect.gen(function* () {
        const sent = [
          ["/p", "m1", "look [Image #1]", [screenshot]],
          ["/q", "m2", "elsewhere", []],
          ["/p", "m3", "last", []],
        ] as const
        const sessions: string[] = []
        for (const [projectPath, messageId, text, images] of sent) {
          const { id } = yield* client["session.create"]({ projectPath })
          sessions.push(id)
          yield* client["session.sendMessage"]({
            sessionId: id,
            messageId,
            text,
            images: [...images],
          })
        }
        sent.forEach(([, messageId], index) =>
          db
            .prepare("UPDATE transcript_events SET at = ? WHERE id = ?")
            .run(1000 + index, messageId),
        )
        db.prepare("UPDATE images SET deleted_at = 1 WHERE id = 'i1'").run()
        const messages = yield* client["transcript.listSentMessages"]({ projectPath: "/p" })
        return { messages, first: sessions[0] }
      }),
    {
      db,
      turns: [turn],
      imageFolder: mkdtempSync(join(tmpdir(), "ivin-images-")),
      scripted: { cycle: true },
    },
  )

  expect(listed.messages).toEqual([
    { id: "m3", sessionId: expect.any(String), text: "last", images: [] },
    {
      id: "m1",
      sessionId: listed.first,
      text: "look [Image #1]",
      images: [{ id: "i1", number: 1, mediaType: "image/png", deleted: true }],
    },
  ])
})
