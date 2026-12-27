import { SessionRpcs } from "@ivin/contracts/session"
import { TranscriptRpcs } from "@ivin/contracts/transcript"
import { Effect, Layer } from "effect"
import { expect, test } from "vitest"
import { layerSessionServices, sessionHandlers } from "./handlers/session.ts"
import { transcriptHandlers } from "./handlers/transcript.ts"
import { idle, running, said, untilSession } from "./test-scripts.ts"
import { newDatabase, testServerFor } from "./test-server.ts"

const { withServer } = testServerFor(
  SessionRpcs.merge(TranscriptRpcs),
  Layer.mergeAll(sessionHandlers, transcriptHandlers),
  layerSessionServices,
)

const send = (toolCallId: string, sessionId: string, text: string, isError = false) => [
  {
    type: "tool_call",
    toolCallId,
    name: "mcp__ivin__send_to_session",
    input: { sessionId, text },
    raw: null,
  } as const,
  { type: "tool_result", toolCallId, output: "", isError, raw: null } as const,
]

test("the messages sent to one session list whole, without those to another or those that failed", async () => {
  const long = "word ".repeat(5000)
  const listed = await withServer(
    (client) =>
      Effect.gen(function* () {
        const { id } = yield* client["session.create"]({ projectPath: "/p" })
        yield* client["session.sendMessage"]({ sessionId: id, messageId: "m1", text: "go" })
        yield* untilSession(client, id, (s) => s.status === "idle")
        return yield* client["transcript.listSessionMessages"]({ sessionId: id, peerId: "s2" })
      }),
    {
      db: newDatabase(),
      turns: [
        [
          running,
          ...send("t1", "s2", long),
          ...send("t2", "s3", "to another"),
          ...send("t3", "s2", "refused", true),
          said("Sent"),
          idle,
        ],
      ],
    },
  )

  expect(listed.map(({ direction, text }) => ({ direction, text }))).toEqual([
    { direction: "sent", text: long },
  ])
})
