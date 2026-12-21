import { SessionRpcs } from "@ivin/contracts/session"
import { type HarnessOutput, type TranscriptItem, TranscriptRpcs } from "@ivin/contracts/transcript"
import type { ScriptedElement } from "@ivin/harness"
import { Effect, Layer, Stream } from "effect"
import { DatabaseSync } from "node:sqlite"
import { expect, test } from "vitest"
import { migrations, runMigrations } from "../shared/adapters/migrations.ts"
import { layerSessionServices, sessionHandlers } from "./handlers/session.ts"
import { transcriptHandlers } from "./handlers/transcript.ts"
import { idle, running, said, interruptShown } from "./test-scripts.ts"
import { type ClientOf, newDatabase, testServerFor } from "./test-server.ts"
import { until } from "./test-waits.ts"
import { trustEveryFolder } from "./trust-every-folder.ts"

const TranscriptItemsRpcs = SessionRpcs.merge(TranscriptRpcs)
type Client = ClientOf<typeof TranscriptItemsRpcs>
const { withServer: withTestServer } = testServerFor(
  TranscriptItemsRpcs,
  Layer.mergeAll(sessionHandlers, transcriptHandlers),
  layerSessionServices,
)

const withServer = <A, E>(
  db: DatabaseSync,
  turns: readonly (readonly ScriptedElement[])[],
  use: (client: Client) => Effect.Effect<A, E>,
) => withTestServer(use, { db, turns })

const statusOf = (client: Client, sessionId: string) =>
  client["session.list"]({ projectPath: "/p" }).pipe(
    Effect.map((sessions) => sessions.find((s) => s.id === sessionId)),
  )

const untilStatus = (client: Client, sessionId: string, status: string) =>
  until(statusOf(client, sessionId), (session) => session?.status === status)

const everything = (client: Client, sessionId: string) =>
  client["transcript.getItems"]({ sessionId, position: null, before: 10_000, after: 0 })

const call = (id: string): HarnessOutput => ({
  type: "tool_call",
  toolCallId: id,
  name: "Bash",
  input: { command: id },
  raw: null,
})
const result = (id: string): HarnessOutput => ({
  type: "tool_result",
  toolCallId: id,
  output: `${id} done`,
  isError: false,
  raw: null,
})
const approval = (requestId: string): HarnessOutput => ({
  type: "approval_request",
  requestId,
  toolCallId: null,
  name: "Bash",
  input: { command: "rm" },
  raw: null,
})
const question: HarnessOutput = {
  type: "question_request",
  requestId: "q1",
  toolCallId: null,
  questions: [
    {
      question: "Which?",
      header: "Pick",
      options: [{ label: "A", description: "" }],
      multiSelect: false,
    },
  ],
  raw: null,
}

const many = Array.from({ length: 30 }, (_, i) => `c${i}`)
const turns: readonly (readonly ScriptedElement[])[] = [
  [
    running,
    said("one"),
    said("two"),
    call("late"),
    ...many.flatMap((id) => [call(id), result(id)]),
    { type: "thinking", text: "hmm", raw: null },
    result("late"),
    said("three"),
    {
      type: "usage",
      inputTokens: 1,
      outputTokens: 1,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      costUsd: null,
      raw: null,
    },
    said("four"),
    idle,
  ],
  [running, approval("r1"), call("after-approval"), result("after-approval"), said("ok"), idle],
  [running, question, said("thanks"), idle],
  [running, said("working"), approval("r2")],
  [running, call("next-run"), result("next-run"), said("again"), idle],
]

// Every page shape the UI asks for: the end, and around each item with small and large windows.
const pagesOf = (client: Client, sessionId: string, positions: readonly number[]) =>
  Effect.forEach(
    [null, ...positions, Math.max(...positions) + 1].flatMap((position) =>
      [
        { before: 3, after: 3 },
        { before: 50, after: 0 },
        { before: 0, after: 50 },
      ].map((window) => ({ position, ...window })),
    ),
    (window) => client["transcript.getItems"]({ sessionId, ...window }),
  )

const scriptedSession = (db: DatabaseSync) =>
  withServer(db, turns, (client) =>
    Effect.gen(function* () {
      const { id } = yield* client["session.create"]({ projectPath: "/p" })
      yield* client["session.sendMessage"]({ sessionId: id, messageId: "m1", text: "go" })
      yield* untilStatus(client, id, "idle")
      yield* client["session.sendMessage"]({ sessionId: id, messageId: "m2", text: "next" })
      yield* untilStatus(client, id, "waiting")
      yield* client["session.answerApproval"]({ sessionId: id, requestId: "r1", allow: true })
      yield* untilStatus(client, id, "idle")
      yield* client["session.sendMessage"]({ sessionId: id, messageId: "m3", text: "ask" })
      yield* untilStatus(client, id, "waiting")
      yield* client["session.answerQuestion"]({
        sessionId: id,
        requestId: "q1",
        answers: [{ question: "Which?", choices: ["A"] }],
      })
      yield* untilStatus(client, id, "idle")
      yield* client["session.sendMessage"]({ sessionId: id, messageId: "m4", text: "more" })
      yield* untilStatus(client, id, "waiting")
      yield* interruptShown(client, id)
      yield* untilStatus(client, id, "idle")
      // New options start a second run, which carries on from the items the first one stored.
      yield* client["session.setRunOptions"]({
        sessionId: id,
        options: { model: "scripted-large" },
      })
      yield* client["session.sendMessage"]({ sessionId: id, messageId: "m5", text: "again" })
      yield* until(everything(client, id), (page) =>
        page.items.some(
          (item) => item.type === "message" && item.text === "again" && item.role === "assistant",
        ),
      )
      return id
    }),
  )

test("every page read from stored items equals the page derived from all of the session's events", async () => {
  const db = newDatabase()
  const sessionId = await scriptedSession(db)

  const { stored, derived, items } = await withServer(db, turns, (client) =>
    Effect.gen(function* () {
      const items = (yield* everything(client, sessionId)).items
      const positions = items.map((item) => item.position)
      const stored = yield* pagesOf(client, sessionId, positions)
      db.prepare("DELETE FROM transcript_item_states WHERE session_id = ?").run(sessionId)
      const derived = yield* pagesOf(client, sessionId, positions)
      return { stored, derived, items }
    }),
  )

  expect(stored).toEqual(derived)
  const byType = (type: TranscriptItem["type"]) => items.filter((item) => item.type === type)
  expect(byType("message").map((item) => item.type === "message" && item.text)).toContain(
    "three\n\nfour",
  )
  expect(
    items.find((item) => item.type === "tool_call" && item.toolCallId === "late"),
  ).toMatchObject({ status: "done", output: "late done" })
  expect(byType("approval")).toMatchObject([{ decision: "allow" }, { decision: "unanswered" }])
  expect(byType("question")).toMatchObject([{ status: "answered" }])
  expect(byType("interruption")).toHaveLength(1)
}, 5000)

test("an item's position is found from its id, and an id the transcript does not hold fails", async () => {
  const db = newDatabase()
  const sessionId = await scriptedSession(db)

  const { items, positions, missing } = await withServer(db, turns, (client) =>
    Effect.gen(function* () {
      const items = (yield* everything(client, sessionId)).items
      const positions = yield* Effect.forEach(items, (item) =>
        client["transcript.getItemPosition"]({ sessionId, itemId: item.id }),
      )
      const missing = yield* client["transcript.getItemPosition"]({
        sessionId,
        itemId: "nowhere",
      }).pipe(Effect.flip)
      return { items, positions, missing }
    }),
  )

  expect(positions).toEqual(items.map((item) => item.position))
  expect(missing._tag).toBe("TranscriptItemNotFound")
}, 5000)

test("a page of a session whose items are current is read without its events", async () => {
  const db = newDatabase()
  const { before, after } = await withServer(db, turns, (client) =>
    Effect.gen(function* () {
      const { id: sessionId } = yield* client["session.create"]({ projectPath: "/p" })
      yield* client["session.sendMessage"]({ sessionId, messageId: "m1", text: "go" })
      const before = yield* until(everything(client, sessionId), (page) =>
        page.items.some((item) => item.type === "message" && item.text === "three\n\nfour"),
      )
      db.prepare("DELETE FROM transcript_events WHERE session_id = ?").run(sessionId)
      return { before, after: yield* everything(client, sessionId) }
    }),
  )

  expect(before.items.length).toBeGreaterThan(30)
  expect(after).toEqual(before)
})

test("a session stored before items existed gets them on its first read, and only once", async () => {
  const db = new DatabaseSync(":memory:")
  Effect.runSync(runMigrations(db, migrations.slice(0, 21)))
  trustEveryFolder(db)
  db.exec(
    `INSERT INTO sessions (id, project_path, working_folder, title, created_at, last_activity_at)
     VALUES ('old', '/p', '/p', 't', 0, 0);
     INSERT INTO transcript_events (id, session_id, sequence, type, at, payload) VALUES
       ('e1', 'old', 1, 'user_message', 1, '{"type":"user_message","text":"hi","raw":null}'),
       ('e2', 'old', 2, 'assistant_text', 2, '{"type":"assistant_text","text":"a","raw":{"x":1}}'),
       ('e3', 'old', 3, 'assistant_text', 3, '{"type":"assistant_text","text":"b","raw":null}')`,
  )
  Effect.runSync(runMigrations(db))

  const { first, second } = await withServer(db, [], (client) =>
    Effect.gen(function* () {
      const first = yield* everything(client, "old")
      db.prepare(
        "UPDATE transcript_items SET payload = json_set(payload, '$.text', 'kept') WHERE id = 'e2'",
      ).run()
      return { first, second: yield* everything(client, "old") }
    }),
  )

  expect(first.items).toMatchObject([
    { id: "e1", text: "hi" },
    { id: "e2", text: "a\n\nb" },
  ])
  expect(second.items[1]).toMatchObject({ id: "e2", text: "kept" })
})

const approvalTurn: readonly ScriptedElement[] = [
  running,
  call("t1"),
  { ...approval("r1"), toolCallId: "t1" } as HarnessOutput,
  said("done"),
  idle,
]

test("stopping a session that waits for an approval leaves the approval unanswered, fails its tool call with the reason, and the session idle", async () => {
  const { item, tool, session, answer } = await withServer(
    newDatabase(),
    [approvalTurn],
    (client) =>
      Effect.gen(function* () {
        const { id } = yield* client["session.create"]({ projectPath: "/p" })
        yield* client["session.sendMessage"]({ sessionId: id, messageId: "m1", text: "go" })
        yield* untilStatus(client, id, "waiting")
        yield* interruptShown(client, id)
        const page = yield* until(
          everything(client, id),
          (page) =>
            page.items.some((item) => item.type === "approval" && item.decision !== null) &&
            page.items.some((item) => item.type === "tool_call" && item.status !== "running"),
        )
        const answer = yield* client["session.answerApproval"]({
          sessionId: id,
          requestId: "r1",
          allow: true,
        }).pipe(Effect.flip)
        return {
          item: page.items.find((item) => item.type === "approval"),
          tool: page.items.find((item) => item.type === "tool_call"),
          session: yield* untilStatus(client, id, "idle"),
          answer: answer._tag,
        }
      }),
  )

  expect(item).toMatchObject({ requestId: "r1", decision: "unanswered" })
  expect(tool).toMatchObject({
    toolCallId: "t1",
    status: "error",
    output: "Not run: the approval was not answered.",
  })
  expect(session).toMatchObject({ status: "idle", waitingFor: null })
  expect(answer).toBe("ApprovalNotOpen")
})

test("a server started on a session left waiting for an approval leaves it unanswered and the session idle", async () => {
  const db = newDatabase()
  const sessionId = await withServer(db, [], (client) =>
    client["session.create"]({ projectPath: "/p" }).pipe(Effect.map((session) => session.id)),
  )
  // As a server that stopped without closing its runs leaves it.
  db.prepare(
    `INSERT INTO transcript_events (id, session_id, sequence, type, at, payload) VALUES
       ('e1', ?, 1, 'user_message', 1, '{"type":"user_message","text":"go"}'),
       ('e2', ?, 2, 'approval_request', 2, ?)`,
  ).run(sessionId, sessionId, JSON.stringify({ ...approval("r1"), raw: undefined }))
  db.prepare("UPDATE sessions SET status = 'waiting', waiting_for = 'approval' WHERE id = ?").run(
    sessionId,
  )

  const { item, session } = await withServer(db, [], (client) =>
    Effect.gen(function* () {
      const page = yield* everything(client, sessionId)
      return {
        item: page.items.find((item) => item.type === "approval"),
        session: yield* statusOf(client, sessionId),
      }
    }),
  )

  expect(item).toMatchObject({ requestId: "r1", decision: "unanswered" })
  expect(session).toMatchObject({ status: "idle", waitingFor: null })
})

test("a new run leaves unanswered, before its first turn ends, the requests an earlier run left open", async () => {
  const db = newDatabase()
  const sessionId = await withServer(db, [], (client) =>
    client["session.create"]({ projectPath: "/p" }).pipe(Effect.map((session) => session.id)),
  )
  // As a server from before requests were closed left it.
  db.prepare(
    `INSERT INTO transcript_events (id, session_id, sequence, type, at, payload) VALUES
       ('e1', ?, 1, 'user_message', 1, '{"type":"user_message","text":"go"}'),
       ('e2', ?, 2, 'approval_request', 2, ?)`,
  ).run(sessionId, sessionId, JSON.stringify({ ...approval("r1"), raw: undefined }))

  const item = await withServer(db, [[running, said("again")]], (client) =>
    Effect.gen(function* () {
      yield* client["session.sendMessage"]({ sessionId, messageId: "m2", text: "again" })
      const page = yield* until(everything(client, sessionId), (page) =>
        page.items.some(
          (item) => item.type === "message" && item.text === "again" && item.role === "assistant",
        ),
      )
      return page.items.find((item) => item.type === "approval")
    }),
  )

  expect(item).toMatchObject({ requestId: "r1", decision: "unanswered" })
})

const usage = (
  inputTokens: number,
  outputTokens: number,
  costUsd: number | null,
  extra: { contextSize?: number; model?: string } = {},
): HarnessOutput => ({
  type: "usage",
  inputTokens,
  outputTokens,
  cacheReadTokens: 7,
  cacheWriteTokens: 3,
  costUsd,
  ...extra,
  raw: null,
})

const context = (tokens: number, costUsd?: number, costSessionId?: string): HarnessOutput => ({
  type: "context",
  tokens,
  ...(costUsd === undefined ? {} : { costUsd }),
  ...(costSessionId === undefined ? {} : { costSessionId }),
  raw: null,
})

test("a session's usage sums its turns, keeps the latest context and grows with each model request", async () => {
  const db = newDatabase()
  const totals = await withServer(
    db,
    [
      [
        running,
        context(40),
        context(60),
        usage(100, 20, 0.5, { contextSize: 200_000, model: "m-1" }),
        usage(10, 5, null, { contextSize: 200_000, model: "m-1" }),
        idle,
      ],
      [running, context(90), usage(1, 1, 0.25, { contextSize: 1_000_000, model: "m-2" }), idle],
    ],
    (client) =>
      Effect.gen(function* () {
        const { id } = yield* client["session.create"]({ projectPath: "/p" })
        const empty = yield* client["transcript.watchUsage"]({ sessionId: id }).pipe(
          Stream.take(1),
          Stream.runCollect,
        )
        yield* client["session.sendMessage"]({ sessionId: id, messageId: "m1", text: "go" })
        yield* untilStatus(client, id, "idle")
        const first = yield* client["transcript.watchUsage"]({ sessionId: id }).pipe(
          Stream.take(1),
          Stream.runCollect,
        )
        // The next message is sent once the stream has delivered its first total.
        const grown = yield* client["transcript.watchUsage"]({ sessionId: id }).pipe(
          Stream.tap((total) =>
            total?.inputTokens === 110
              ? client["session.sendMessage"]({ sessionId: id, messageId: "m2", text: "more" })
              : Effect.void,
          ),
          Stream.takeUntil((total) => total?.inputTokens === 111),
          Stream.runCollect,
        )
        return { empty, first, grown }
      }),
  )

  expect(totals.empty).toEqual([null])
  const afterFirstTurn = {
    contextTokens: 60,
    contextSize: 200_000,
    model: "m-1",
    inputTokens: 110,
    outputTokens: 25,
    cacheReadTokens: 14,
    cacheWriteTokens: 6,
    costUsd: 0.5,
  }
  expect(totals.first).toEqual([afterFirstTurn])
  expect(totals.grown.at(0)).toEqual(afterFirstTurn)
  expect(totals.grown.at(-1)).toEqual({
    contextTokens: 90,
    contextSize: 1_000_000,
    model: "m-2",
    inputTokens: 111,
    outputTokens: 26,
    cacheReadTokens: 21,
    cacheWriteTokens: 9,
    costUsd: 0.75,
  })
})

test("a session's usage takes the latest cumulative cost per provider session and sums across new conversations", async () => {
  const db = newDatabase()
  const totals = await withServer(
    db,
    [
      [running, context(40, 0.12, "ses_1"), usage(100, 20, null, { contextSize: 200_000 }), idle],
      [
        running,
        context(90, 0.35, "ses_1"),
        context(95),
        usage(50, 10, null, { contextSize: 200_000 }),
        idle,
      ],
      [running, context(30, 0.15, "ses_2"), usage(25, 5, null, { contextSize: 200_000 }), idle],
    ],
    (client) =>
      Effect.gen(function* () {
        const { id } = yield* client["session.create"]({ projectPath: "/p" })
        yield* client["session.sendMessage"]({ sessionId: id, messageId: "m1", text: "first" })
        yield* untilStatus(client, id, "idle")
        const first = yield* client["transcript.watchUsage"]({ sessionId: id }).pipe(
          Stream.take(1),
          Stream.runCollect,
        )
        yield* client["session.sendMessage"]({ sessionId: id, messageId: "m2", text: "second" })
        yield* untilStatus(client, id, "idle")
        const second = yield* client["transcript.watchUsage"]({ sessionId: id }).pipe(
          Stream.take(1),
          Stream.runCollect,
        )
        yield* client["session.sendMessage"]({ sessionId: id, messageId: "m3", text: "third" })
        yield* untilStatus(client, id, "idle")
        const third = yield* client["transcript.watchUsage"]({ sessionId: id }).pipe(
          Stream.take(1),
          Stream.runCollect,
        )
        return { first, second, third }
      }),
  )

  expect(totals.first).toEqual([expect.objectContaining({ contextTokens: 40, costUsd: 0.12 })])
  expect(totals.second).toEqual([expect.objectContaining({ contextTokens: 95, costUsd: 0.35 })])
  expect(totals.third).toEqual([expect.objectContaining({ contextTokens: 30, costUsd: 0.5 })])
})

test("a session's usage has no context size from a compaction with no size after it until a new size", async () => {
  const compacted = (
    afterTokens: number | null,
    outcome: "completed" | "failed" = "completed",
  ): HarnessOutput => ({
    type: "compaction_ended",
    outcome,
    auto: false,
    beforeTokens: 400,
    afterTokens,
    reason: null,
    raw: null,
  })
  const db = newDatabase()
  const totals = await withServer(
    db,
    [
      [
        running,
        context(400),
        usage(400, 10, null),
        compacted(null),
        compacted(null, "failed"),
        idle,
      ],
      [running, context(50), usage(50, 5, null), idle],
      [running, compacted(30), idle],
    ],
    (client) =>
      Effect.gen(function* () {
        const { id } = yield* client["session.create"]({ projectPath: "/p" })
        const after = (text: string) =>
          Effect.gen(function* () {
            yield* client["session.sendMessage"]({ sessionId: id, messageId: text, text })
            yield* untilStatus(client, id, "idle")
            return yield* client["transcript.watchUsage"]({ sessionId: id }).pipe(
              Stream.take(1),
              Stream.runCollect,
            )
          })
        return { compacted: yield* after("a"), next: yield* after("b"), sized: yield* after("c") }
      }),
  )

  expect(totals.compacted).toEqual([expect.objectContaining({ contextTokens: null })])
  expect(totals.next).toEqual([expect.objectContaining({ contextTokens: 50 })])
  expect(totals.sized).toEqual([expect.objectContaining({ contextTokens: 50 })])
})

test("a session's usage leaves costUsd null when no event reports a cost", async () => {
  const db = newDatabase()
  const total = await withServer(
    db,
    [[running, context(40), usage(100, 20, null, { contextSize: 200_000, model: "m-1" }), idle]],
    (client) =>
      Effect.gen(function* () {
        const { id } = yield* client["session.create"]({ projectPath: "/p" })
        yield* client["session.sendMessage"]({ sessionId: id, messageId: "m1", text: "go" })
        yield* untilStatus(client, id, "idle")
        return yield* client["transcript.watchUsage"]({ sessionId: id }).pipe(
          Stream.take(1),
          Stream.runCollect,
        )
      }),
  )

  expect(total).toEqual([expect.objectContaining({ contextTokens: 40, costUsd: null })])
})
