import { ProjectRpcs } from "@ivin/contracts/project"
import { SessionRpcs } from "@ivin/contracts/session"
import { TabRpcs } from "@ivin/contracts/tab"
import { type HarnessOutput, TranscriptRpcs } from "@ivin/contracts/transcript"
import type { ScriptedElement } from "@ivin/harness"
import { Effect, Layer } from "effect"
import type { DatabaseSync } from "node:sqlite"
import { expect, test } from "vitest"
import { projectHandlers } from "./handlers/project.ts"
import { sessionHandlers } from "./handlers/session.ts"
import { layerTabServices, tabHandlers } from "./handlers/tab.ts"
import { transcriptHandlers } from "./handlers/transcript.ts"
import { idle, itemsOf, running } from "./test-scripts.ts"
import { type ClientOf, newDatabase, testServerFor } from "./test-server.ts"
import { until } from "./test-waits.ts"

const Rpcs = ProjectRpcs.merge(SessionRpcs, TabRpcs, TranscriptRpcs)
type Client = ClientOf<typeof Rpcs>
const { withServer: withTestServer } = testServerFor(
  Rpcs,
  Layer.mergeAll(projectHandlers, sessionHandlers, tabHandlers, transcriptHandlers),
  layerTabServices,
)
const withServer = <A, E>(
  db: DatabaseSync,
  turns: readonly (readonly ScriptedElement[])[],
  use: (client: Client) => Effect.Effect<A, E>,
) => withTestServer(use, { db, turns })

const called = (toolCallId: string, name: string, input: unknown, output = ""): HarnessOutput[] => [
  { type: "tool_call", toolCallId, name, input, raw: null },
  { type: "tool_result", toolCallId, output, isError: false, raw: null },
]
const create = (id: string) =>
  called(`c${id}`, "TaskCreate", { subject: `To-do ${id}` }, `Task #${id} created successfully: x`)
const send = (client: Client, sessionId: string) =>
  client["session.sendMessage"]({ sessionId, messageId: crypto.randomUUID(), text: "go" })
const lastList = (client: Client, sessionId: string) =>
  Effect.map(itemsOf(client, sessionId), (items) =>
    items.findLast((item) => item.type === "tool_call" && item.todos !== undefined),
  )
const untilList = (client: Client, sessionId: string, id: string) =>
  until(lastList(client, sessionId), (item) => item?.type === "tool_call" && item.toolCallId === id)

test("an unfinished list and its close outlive the server, until the agent changes the list", async () => {
  const db = newDatabase()
  const id = await withServer(db, [[running, ...create("1"), ...create("2"), idle]], (client) =>
    Effect.gen(function* () {
      const created = yield* client["session.create"]({ projectPath: "/p" })
      yield* send(client, created.id)
      yield* untilList(client, created.id, "c2")
      yield* client["session.closeTodoList"]({ sessionId: created.id, toolCallId: "c2" })
      return created.id
    }),
  )
  const update = called("u1", "TaskUpdate", { taskId: "1", status: "completed" })
  const [before, after] = await withServer(db, [[running, ...update, idle]], (client) =>
    Effect.gen(function* () {
      const closed = yield* lastList(client, id)
      yield* send(client, id)
      return [closed, yield* untilList(client, id, "u1")] as const
    }),
  )

  expect(before).toMatchObject({ toolCallId: "c2", todosClosed: true })
  expect(after).toMatchObject({
    toolCallId: "u1",
    todos: [
      { id: "1", text: "To-do 1", status: "completed" },
      { id: "2", text: "To-do 2", status: "pending" },
    ],
  })
  expect(after).not.toHaveProperty("todosClosed")
})
