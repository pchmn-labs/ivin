import { noProjectDefaults } from "@ivin/contracts/harness"
import { ProjectRpcs } from "@ivin/contracts/project"
import { SessionRpcs } from "@ivin/contracts/session"
import { TranscriptRpcs } from "@ivin/contracts/transcript"
import type { PicturePage } from "@ivin/diagram/page"
import { Effect, Layer } from "effect"
import { expect, test } from "vitest"
import { DiagramPainter } from "../modules/session/usecases/diagram-painter.ts"
import { projectHandlers } from "./handlers/project.ts"
import { layerSessionServices, sessionHandlers } from "./handlers/session.ts"
import { transcriptHandlers } from "./handlers/transcript.ts"
import { itemsOf } from "./test-scripts.ts"
import { type ClientOf, newDatabase, testServerFor } from "./test-server.ts"

const DiagramRpcs = ProjectRpcs.merge(SessionRpcs, TranscriptRpcs)
const painted: PicturePage[] = []
const { withServer } = testServerFor(
  DiagramRpcs,
  Layer.mergeAll(projectHandlers, sessionHandlers, transcriptHandlers).pipe(
    Layer.provide(
      Layer.succeed(DiagramPainter)({
        paint: ({ light }) =>
          Effect.sync(() => {
            painted.push(light)
            return { scheme: "light" as const, data: "cGljdHVyZQ==" }
          }),
      }),
    ),
  ),
  layerSessionServices,
)

const diagram = (card: string) => ({
  title: "Jobs",
  cards: [
    { id: "a", title: card, icon: "table" },
    { id: "b", title: "Worker", main: true },
  ],
  links: [{ from: "a", to: "b" }],
})

const cardsOf = (client: ClientOf<typeof DiagramRpcs>, sessionId: string) =>
  itemsOf(client, sessionId).pipe(
    Effect.map((items) =>
      items.flatMap((item) => (item.type === "diagram" ? [item.diagram.cards[0]!.title] : [])),
    ),
  )

test("a drawn diagram is in the transcript after a restart, where its correction replaces it", async () => {
  const db = newDatabase()
  const sessionId = await withServer(
    (client) =>
      Effect.gen(function* () {
        yield* client["project.open"]({ path: "/p" })
        const { id } = yield* client["session.create"]({ projectPath: "/p" })
        const drawn = yield* client["session.drawDiagram"]({
          sessionId: id,
          diagram: diagram("Queue"),
          show: true,
        })
        expect(drawn.picture).toBe("cGljdHVyZQ==")
        expect(yield* cardsOf(client, id)).toEqual(["Queue"])
        return id
      }),
    { db },
  )
  await withServer(
    (client) =>
      Effect.gen(function* () {
        expect(yield* cardsOf(client, sessionId)).toEqual(["Queue"])
        yield* client["session.drawDiagram"]({ sessionId, diagram: diagram("Topic"), show: true })
        yield* client["session.drawDiagram"]({ sessionId, diagram: diagram("Out"), show: false })
        expect(yield* cardsOf(client, sessionId)).toEqual(["Topic"])
      }),
    { db },
  )
})

test("the project's diagram theme colours the picture and the export", async () => {
  await withServer((client) =>
    Effect.gen(function* () {
      yield* client["project.open"]({ path: "/p" })
      const { id: sessionId } = yield* client["session.create"]({ projectPath: "/p" })
      const draw = client["session.drawDiagram"]({
        sessionId,
        diagram: diagram("Queue"),
        show: false,
      })
      const before = yield* draw
      yield* client["project.setDefaults"]({
        path: "/p",
        defaults: { ...noProjectDefaults, diagramTheme: "terracotta" },
      })
      const after = yield* draw
      const ground = (html: string) => /background:(#\w+)/.exec(html)![1]
      expect(ground(after.html)).not.toBe(ground(before.html))
      expect(ground(painted.at(-1)!.html)).toBe(ground(after.html))
    }),
  )
})
