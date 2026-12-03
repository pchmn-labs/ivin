import { pastedBlock } from "@ivin/contracts/pasted-text"
import { scriptedRead } from "@ivin/harness"
import { Effect } from "effect"
import { expect, test } from "vitest"
import { askedApproval, idle, running, said, untilSession } from "./test-scripts.ts"
import { newDatabase, withServer } from "./test-server.ts"

test("the user messages that open a turn list with the start of their text and of the turn's last answer", async () => {
  const listed = await withServer(
    (client) =>
      Effect.gen(function* () {
        const { id } = yield* client["session.create"]({ projectPath: "/p" })
        yield* client["session.sendMessage"]({ sessionId: id, messageId: "m1", text: "go" })
        yield* untilSession(client, id, (s) => s.status === "waiting")
        yield* client["session.sendMessage"]({ sessionId: id, messageId: "m2", text: "steer" })
        yield* client["session.answerApproval"]({ sessionId: id, requestId: "r1", allow: true })
        yield* untilSession(client, id, (s) => s.status === "idle")
        yield* client["session.sendMessage"]({
          sessionId: id,
          messageId: "m3",
          text: `see ${pastedBlock("a\n".repeat(400))} and ${"x".repeat(400)}`,
        })
        yield* untilSession(client, id, (s) => s.status === "idle")
        return yield* client["transcript.listUserMessages"]({ sessionId: id })
      }),
    {
      db: newDatabase(),
      turns: [
        [running, said("Looking"), askedApproval, scriptedRead, said("Done"), idle],
        [running, idle],
      ],
      scripted: { reportSession: true },
    },
  )

  expect(listed.map(({ id, lastAgentMessage }) => ({ id, lastAgentMessage }))).toEqual([
    { id: "m1", lastAgentMessage: "Done" },
    { id: "m3", lastAgentMessage: null },
  ])
  expect(listed[0]!.position).toBeLessThan(listed[1]!.position)
  expect(listed[1]!.text).toBe(`see [Pasted text] and ${"x".repeat(400)}`.slice(0, 300))
})
