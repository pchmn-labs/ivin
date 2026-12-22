import { SessionRpcs } from "@ivin/contracts/session"
import { type HarnessOutput, TranscriptRpcs } from "@ivin/contracts/transcript"
import { Effect, Fiber, Layer, Stream } from "effect"
import { expect, test } from "vitest"
import { SHORT_TEXT_LIMIT } from "../modules/transcript/rules/shorten-tool-call.ts"
import { layerSessionServices, sessionHandlers } from "./handlers/session.ts"
import { transcriptHandlers } from "./handlers/transcript.ts"
import { idle, running } from "./test-scripts.ts"
import { newDatabase, testServerFor } from "./test-server.ts"
import { forkWatch, until } from "./test-waits.ts"

const { withServer: withTestServer } = testServerFor(
  SessionRpcs.merge(TranscriptRpcs),
  Layer.mergeAll(sessionHandlers, transcriptHandlers),
  layerSessionServices,
)

const call = (id: string, name: string, input: unknown): HarnessOutput => ({
  type: "tool_call",
  toolCallId: id,
  name,
  input,
  raw: null,
})
const result = (id: string, output: string): HarnessOutput => ({
  type: "tool_result",
  toolCallId: id,
  output,
  isError: false,
  raw: null,
})

const HUGE_OUTPUT = `start\n${"x".repeat(1_000_000)}`
const HUGE_CONTENT = `${"line\n".repeat(200_000)}last\n`
const EDIT_BEFORE = Array.from({ length: 500 }, (_, i) => `line ${i}`).join("\n")
const EDIT_AFTER = EDIT_BEFORE.replace("line 250", "changed")

const turns: readonly (readonly HarnessOutput[])[] = [
  [
    running,
    call("bash", "Bash", { command: "cat big" }),
    result("bash", HUGE_OUTPUT),
    call("write", "Write", { file_path: "/w/big.ts", content: HUGE_CONTENT }),
    result("write", "File created successfully at: /w/big.ts"),
    call("edit", "Edit", {
      file_path: "/w/a.ts",
      old_string: EDIT_BEFORE,
      new_string: EDIT_AFTER,
    }),
    result("edit", "ok"),
    idle,
  ],
]

const seeded = (db = newDatabase()) =>
  withTestServer(
    (client) =>
      Effect.gen(function* () {
        const { id } = yield* client["session.create"]({ projectPath: "/p" })
        yield* client["session.sendMessage"]({ sessionId: id, messageId: "m1", text: "go" })
        const page = yield* until(
          client["transcript.getItems"]({ sessionId: id, position: null, before: 10, after: 0 }),
          (page) =>
            page.items.filter((item) => item.type === "tool_call" && item.status === "done")
              .length === 3,
        )
        return { id, page }
      }),
    { db, turns },
  )

test("a tool call travels with a few KB of its long output and input, and the whole call reads on open", async () => {
  const db = newDatabase()
  const { id, page } = await seeded(db)
  const items = page.items.filter((item) => item.type === "tool_call")
  expect(items).toHaveLength(3)

  const bash = items.find((item) => item.toolCallId === "bash")!
  expect(bash.output!.length).toBeLessThanOrEqual(SHORT_TEXT_LIMIT)
  expect(bash.outputSize).toBe(HUGE_OUTPUT.length)
  expect(JSON.stringify(bash).length).toBeLessThan(SHORT_TEXT_LIMIT * 2)

  const write = items.find((item) => item.toolCallId === "write")!
  expect((write.input as { content: string }).content.length).toBeLessThanOrEqual(SHORT_TEXT_LIMIT)
  expect(write.inputSizes).toEqual([{ path: "content", size: HUGE_CONTENT.length }])
  expect(write.fileChange).toEqual({
    path: "/w/big.ts",
    added: 200_001,
    removed: 0,
    created: true,
  })

  const edit = items.find((item) => item.toolCallId === "edit")!
  expect(edit.inputSizes?.map((field) => field.path)).toEqual(["old_string", "new_string"])
  expect(edit.fileChange).toEqual({
    path: "/w/a.ts",
    added: 1,
    removed: 1,
    created: null,
  })

  const { bashFull, writeFull, editFull } = await withTestServer(
    (client) =>
      Effect.gen(function* () {
        return {
          bashFull: yield* client["transcript.getToolCall"]({ sessionId: id, itemId: bash.id }),
          writeFull: yield* client["transcript.getToolCall"]({ sessionId: id, itemId: write.id }),
          editFull: yield* client["transcript.getToolCall"]({ sessionId: id, itemId: edit.id }),
        }
      }),
    { db },
  )
  expect(bashFull.output).toBe(HUGE_OUTPUT)
  expect((writeFull.input as { content: string }).content).toBe(HUGE_CONTENT)
  expect(editFull.input).toMatchObject({ old_string: EDIT_BEFORE, new_string: EDIT_AFTER })

  const stored = db
    .prepare("SELECT payload FROM transcript_events WHERE session_id = ? AND type = 'tool_result'")
    .all(id) as { payload: string }[]
  expect(JSON.parse(stored[0]!.payload).output).toBe(HUGE_OUTPUT)

  const storedItems = (
    db
      .prepare("SELECT payload FROM transcript_items WHERE session_id = ? AND type = 'tool_call'")
      .all(id) as { payload: string }[]
  ).map((row) => JSON.parse(row.payload) as { toolCallId: string; fileChange?: unknown })
  expect(storedItems.find((item) => item.toolCallId === "edit")?.fileChange).toEqual({
    path: "/w/a.ts",
    added: 1,
    removed: 1,
    created: null,
  })
})

test("reading a tool call the transcript does not hold fails as not found", async () => {
  const { id } = await seeded()
  const missing = await withTestServer(
    (client) =>
      client["transcript.getToolCall"]({ sessionId: id, itemId: "nowhere" }).pipe(Effect.flip),
    { turns },
  )
  expect(missing._tag).toBe("TranscriptItemNotFound")
})

test("a live tool call upsert carries the shortened output and its size", async () => {
  const huge = `start\n${"y".repeat(1_000_000)}`
  const changes = await withTestServer(
    (client) =>
      Effect.gen(function* () {
        const { id } = yield* client["session.create"]({ projectPath: "/p" })
        const watching = yield* forkWatch(
          client["transcript.watchItems"]({ sessionId: id, before: 10 }),
          (stream) =>
            stream.pipe(
              Stream.map((change) =>
                change.type === "upsert" &&
                change.item.type === "tool_call" &&
                change.item.status === "done"
                  ? change.item
                  : null,
              ),
              Stream.filter((item) => item !== null),
              Stream.take(1),
              Stream.runCollect,
            ),
        )
        yield* client["session.sendMessage"]({ sessionId: id, messageId: "m1", text: "go" })
        return yield* Fiber.join(watching)
      }),
    {
      turns: [[running, call("bash", "Bash", { command: "cat big" }), result("bash", huge), idle]],
    },
  )
  expect(changes[0]).toMatchObject({
    output: huge.slice(0, SHORT_TEXT_LIMIT),
    outputSize: huge.length,
  })
})
