import { ProjectRpcs } from "@ivin/contracts/project"
import { SessionRpcs } from "@ivin/contracts/session"
import { TranscriptRpcs } from "@ivin/contracts/transcript"
import { Effect, Layer } from "effect"
import { expect, test } from "vitest"
import { DrawingPainter } from "../modules/session/usecases/drawing-painter.ts"
import { projectHandlers } from "./handlers/project.ts"
import { layerSessionServices, sessionHandlers } from "./handlers/session.ts"
import { transcriptHandlers } from "./handlers/transcript.ts"
import { itemsOf } from "./test-scripts.ts"
import { type ClientOf, newDatabase, testServerFor } from "./test-server.ts"

const DrawingRpcs = ProjectRpcs.merge(SessionRpcs, TranscriptRpcs)
const { withServer } = testServerFor(
  DrawingRpcs,
  Layer.mergeAll(projectHandlers, sessionHandlers, transcriptHandlers).pipe(
    Layer.provide(
      Layer.succeed(DrawingPainter)({
        paint: ({ light }) =>
          Effect.sync(() => {
            const data = light.includes("flat") ? null : "cGljdHVyZQ=="
            return { scheme: "light" as const, data }
          }),
      }),
    ),
  ),
  layerSessionServices,
)

const drawing = (html: string) => ({ title: "Jobs", html })

const textsOf = (client: ClientOf<typeof DrawingRpcs>, sessionId: string) =>
  itemsOf(client, sessionId).pipe(
    Effect.map((items) =>
      items.flatMap((item) =>
        item.type === "drawing" ? [item.drawing.html.replaceAll(/<[^>]*>/g, "")] : [],
      ),
    ),
  )

test("a drawn drawing is in the transcript after a restart, where its correction replaces it", async () => {
  const db = newDatabase()
  const sessionId = await withServer(
    (client) =>
      Effect.gen(function* () {
        yield* client["project.open"]({ path: "/p" })
        const { id } = yield* client["session.create"]({ projectPath: "/p" })
        const drawn = yield* client["session.showDrawing"]({
          sessionId: id,
          ...drawing("Queue"),
          show: true,
        })
        expect(drawn.picture).toBe("cGljdHVyZQ==")
        expect(yield* textsOf(client, id)).toEqual(["Queue"])
        return id
      }),
    { db },
  )
  await withServer(
    (client) =>
      Effect.gen(function* () {
        expect(yield* textsOf(client, sessionId)).toEqual(["Queue"])
        yield* client["session.showDrawing"]({ sessionId, ...drawing("Topic"), show: true })
        yield* client["session.showDrawing"]({ sessionId, ...drawing("Out"), show: false })
        expect(yield* textsOf(client, sessionId)).toEqual(["Topic"])
      }),
    { db },
  )
})

test("a drawing with no height is refused, and is not added to the transcript", async () => {
  await withServer((client) =>
    Effect.gen(function* () {
      yield* client["project.open"]({ path: "/p" })
      const { id: sessionId } = yield* client["session.create"]({ projectPath: "/p" })
      const refused = yield* Effect.flip(
        client["session.showDrawing"]({ sessionId, ...drawing("<i id=flat></i>"), show: true }),
      )
      expect(refused).toMatchObject({ problem: expect.stringContaining("no height") })
      expect(yield* textsOf(client, sessionId)).toEqual([])
    }),
  )
})
