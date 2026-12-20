import { SessionRpcs } from "@ivin/contracts/session"
import { SettingRpcs } from "@ivin/contracts/setting"
import { type HarnessOutput, TranscriptRpcs } from "@ivin/contracts/transcript"
import {
  layerHarnesses,
  layerScripted,
  scriptedFailure,
  type StartInput,
  type ApprovalDecision,
  type ScriptedElement,
  type ScriptedOptions,
  type ScriptedSend,
} from "@ivin/harness"
import { Effect, Fiber, Layer, Stream } from "effect"
import { TestClock } from "effect/testing"
import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { DatabaseSync } from "node:sqlite"
import { expect, test } from "vitest"
import { layerKeybindingsFileOf } from "../modules/keybinding/usecases/keybindings-file.ts"
import { ProjectIconFolder } from "../modules/project/usecases/project-icon-files.ts"
import { WorkingFolderRoot } from "../modules/project/usecases/working-folder-root.ts"
import { ServerInfo } from "../modules/server/usecases/server-info.ts"
import { layerSettingsFileOf } from "../modules/setting/usecases/settings-file.ts"
import { FileFolder } from "../modules/transcript/usecases/file-folder.ts"
import { ImageFolder } from "../modules/transcript/usecases/image-folder.ts"
import { Database } from "../shared/adapters/database.ts"
import { migrations, runMigrations } from "../shared/adapters/migrations.ts"
import { layerSessionServices as layerServices, sessionHandlers } from "./handlers/session.ts"
import { settingHandlers } from "./handlers/setting.ts"
import { transcriptHandlers } from "./handlers/transcript.ts"
import { calledTool } from "./test-scripts.ts"
import { testServerInfo } from "./test-server-info.ts"
import { type ClientOf, newDatabase, testServerFor } from "./test-server.ts"
import { forkWatch, until } from "./test-waits.ts"
import { trustEveryFolder } from "./trust-every-folder.ts"

const SessionTestRpcs = SessionRpcs.merge(SettingRpcs, TranscriptRpcs)
type Client = ClientOf<typeof SessionTestRpcs>
const handlers = Layer.mergeAll(sessionHandlers, settingHandlers, transcriptHandlers)
const {
  makeClient,
  serverLayer,
  withServer: withTestServer,
} = testServerFor(SessionTestRpcs, handlers, layerServices)

const turn: readonly HarnessOutput[] = [
  { type: "status", status: "running", raw: { from: "scripted" } },
  { type: "assistant_text", text: "Looking.", raw: null },
  { type: "tool_call", toolCallId: "t1", name: "ls", input: { path: "." }, raw: null },
  { type: "tool_result", toolCallId: "t1", output: "a.txt", isError: false, raw: null },
  { type: "assistant_text", text: "Found a.txt.", raw: null },
  { type: "status", status: "idle", raw: null },
]

const scriptedOptions = (sent: ScriptedSend[], options: ScriptedOptions) => ({
  reportSession: true,
  ...options,
  sent,
})

const withServer = <A, E>(
  db: DatabaseSync,
  turns: readonly (readonly ScriptedElement[])[],
  sent: ScriptedSend[],
  use: (client: Client) => Effect.Effect<A, E>,
  options: ScriptedOptions = {},
) => withTestServer(use, { db, turns, scripted: scriptedOptions(sent, options) })

const withTestClock = <A, E>(
  db: DatabaseSync,
  turns: readonly (readonly ScriptedElement[])[],
  use: (client: Client) => Effect.Effect<A, E, TestClock.TestClock>,
) =>
  Effect.runPromise(
    makeClient().pipe(
      Effect.flatMap(use),
      Effect.provide(serverLayer({ db, turns, scripted: scriptedOptions([], {}) })),
      Effect.provide(TestClock.layer()),
      Effect.scoped,
    ),
  )

const endOfTranscript = (client: Client, sessionId: string) =>
  client["transcript.getItems"]({ sessionId, position: null, before: 100, after: 100 })

const untilItems = (client: Client, sessionId: string, count: number) =>
  until(endOfTranscript(client, sessionId), (page) => {
    const done = page.items.at(-1)
    return page.items.length >= count && done?.type === "message" && done.text.endsWith("a.txt.")
  })

test("a created session is listed for its project, newest activity first", async () => {
  const sessions = await withTestClock(newDatabase(), [turn], (client) =>
    Effect.gen(function* () {
      const first = yield* client["session.create"]({ projectPath: "/p/one" })
      const second = yield* client["session.create"]({ projectPath: "/p/one" })
      yield* client["session.create"]({ projectPath: "/p/other" })
      yield* TestClock.adjust("1 second")
      yield* client["session.sendMessage"]({ sessionId: first.id, messageId: "m1", text: "hello" })
      return { first, second, listed: yield* client["session.list"]({ projectPath: "/p/one" }) }
    }),
  )

  expect(sessions.listed.map((s) => s.id)).toEqual([sessions.first.id, sessions.second.id])
})

test("a session reports the harness of the server's provider", async () => {
  const { created, listed } = await withServer(newDatabase(), [], [], (client) =>
    Effect.gen(function* () {
      const created = yield* client["session.create"]({ projectPath: "/p" })
      return { created, listed: yield* client["session.list"]({ projectPath: "/p" }) }
    }),
  )

  expect(created.harness).toBe("scripted")
  expect(listed.map((s) => s.harness)).toEqual(["scripted"])
})

test("a session stored before sessions recorded their harness runs on claude", async () => {
  const db = new DatabaseSync(":memory:")
  Effect.runSync(
    runMigrations(
      db,
      migrations.filter((m) => m.version <= 9),
    ),
  )
  db.prepare(
    `INSERT INTO sessions (id, project_path, working_folder, title, created_at, last_activity_at)
     VALUES ('s', '/p', '/p', 't', 0, 0)`,
  ).run()
  Effect.runSync(runMigrations(db))
  trustEveryFolder(db)

  const listed = await withServer(db, [], [], (client) =>
    client["session.list"]({ projectPath: "/p" }),
  )

  expect(listed.map((s) => s.harness)).toEqual(["claude"])
})

test("a session is renamed, and an unknown session is not found", async () => {
  const { renamed, error } = await withServer(newDatabase(), [], [], (client) =>
    Effect.gen(function* () {
      const session = yield* client["session.create"]({ projectPath: "/p" })
      const renamed = yield* client["session.rename"]({ sessionId: session.id, title: " Mine " })
      const error = yield* Effect.flip(client["session.rename"]({ sessionId: "nope", title: "x" }))
      return { renamed, error }
    }),
  )

  expect(renamed.title).toBe("Mine")
  expect(error._tag).toBe("SessionNotFound")
})

test("the first message sets the title, and a rename is never overwritten by it", async () => {
  const titles = await withServer(newDatabase(), [turn, turn], [], (client) =>
    Effect.gen(function* () {
      const a = yield* client["session.create"]({ projectPath: "/p" })
      const b = yield* client["session.create"]({ projectPath: "/p" })
      const afterFirst = yield* client["session.sendMessage"]({
        sessionId: a.id,
        messageId: "m1",
        text: "  Fix the login bug\nplease  ",
      })
      yield* client["session.rename"]({ sessionId: b.id, title: "My name" })
      const afterRenamed = yield* client["session.sendMessage"]({
        sessionId: b.id,
        messageId: "m2",
        text: "something else",
      })
      return [afterFirst.title, afterRenamed.title]
    }),
  )

  expect(titles).toEqual(["Fix the login bug", "My name"])
})

test("the agent renames its session over the first message's title, but never over the user's", async () => {
  const result = await withServer(newDatabase(), [turn, turn], [], (client) =>
    Effect.gen(function* () {
      const a = yield* client["session.create"]({ projectPath: "/p" })
      const b = yield* client["session.create"]({ projectPath: "/p" })
      yield* client["session.sendMessage"]({ sessionId: a.id, messageId: "m1", text: "ok go" })
      const first = yield* client["session.rename"]({
        sessionId: a.id,
        title: "Fix tab drag",
        by: "agent",
      })
      const second = yield* client["session.rename"]({
        sessionId: a.id,
        title: "Fix tab drop",
        by: "agent",
      })
      yield* client["session.rename"]({ sessionId: b.id, title: "My name" })
      const refused = yield* Effect.flip(
        client["session.rename"]({ sessionId: b.id, title: "Agent name", by: "agent" }),
      )
      const listed = yield* client["session.list"]({ projectPath: "/p" })
      const kept = listed.find((session) => session.id === b.id)?.title
      return { first: first.title, second: second.title, refused: refused._tag, kept }
    }),
  )

  expect(result).toEqual({
    first: "Fix tab drag",
    second: "Fix tab drop",
    refused: "SessionTitleChosenByUser",
    kept: "My name",
  })
})

test("a title the agent gives before the first message is not replaced by it", async () => {
  const title = await withServer(newDatabase(), [turn], [], (client) =>
    Effect.gen(function* () {
      const session = yield* client["session.create"]({ projectPath: "/p" })
      yield* client["session.rename"]({ sessionId: session.id, title: "Agent name", by: "agent" })
      const sent = yield* client["session.sendMessage"]({
        sessionId: session.id,
        messageId: "m1",
        text: "something",
      })
      return sent.title
    }),
  )

  expect(title).toBe("Agent name")
})

test("sending a message stores the user message then the scripted events in order, without their raw lines, and its items come back as one tool call and its result, paged around a position", async () => {
  const db = newDatabase()
  const sent: ScriptedSend[] = []
  const { sessionId, page, around } = await withServer(db, [turn], sent, (client) =>
    Effect.gen(function* () {
      const session = yield* client["session.create"]({ projectPath: "/p" })
      yield* client["session.sendMessage"]({
        sessionId: session.id,
        messageId: "msg-1",
        text: "go",
      })
      const page = yield* untilItems(client, session.id, 4)
      const around = yield* client["transcript.getItems"]({
        sessionId: session.id,
        position: 4,
        before: 1,
        after: 1,
      })
      return { sessionId: session.id, page, around }
    }),
  )

  const rows = db
    .prepare(
      "SELECT id, sequence, type, payload FROM transcript_events WHERE session_id = ? ORDER BY sequence",
    )
    .all(sessionId) as { id: string; sequence: number; type: string; payload: string }[]
  expect(rows.map((r) => [r.sequence, r.type])).toEqual([
    [1, "user_message"],
    [2, "status"],
    [3, "assistant_text"],
    [4, "tool_call"],
    [5, "tool_result"],
    [6, "assistant_text"],
    [7, "status"],
  ])
  expect(rows[0]!.id).toBe("msg-1")
  expect(rows.filter((r) => "raw" in JSON.parse(r.payload))).toEqual([])
  expect(sent).toEqual([{ sessionId, id: "msg-1", text: "go", images: [] }])

  expect(page.items.map((item) => item.type)).toEqual([
    "message",
    "message",
    "tool_call",
    "message",
  ])
  expect(page.items[0]).toMatchObject({ id: "msg-1", role: "user", text: "go" })
  expect(page.items[2]).toMatchObject({
    type: "tool_call",
    toolCallId: "t1",
    status: "done",
    output: "a.txt",
  })
  expect(page).toMatchObject({ hasBefore: false, hasAfter: false })
  expect(around.items.map((item) => item.type)).toEqual(["message", "tool_call"])
  expect(around).toMatchObject({ hasBefore: true, hasAfter: true })
})

test("watching a session starts with the last items as a page, then streams upserts", async () => {
  const changes = await withServer(newDatabase(), [turn, turn], [], (client) =>
    Effect.gen(function* () {
      const session = yield* client["session.create"]({ projectPath: "/p" })
      yield* client["session.sendMessage"]({ sessionId: session.id, messageId: "m1", text: "go" })
      yield* untilItems(client, session.id, 4)
      const watching = yield* forkWatch(
        client["transcript.watchItems"]({ sessionId: session.id, before: 2 }),
        (stream) => stream.pipe(Stream.take(6), Stream.runCollect),
      )
      yield* client["session.sendMessage"]({
        sessionId: session.id,
        messageId: "m2",
        text: "again",
      })
      return yield* Fiber.join(watching)
    }),
  )

  const [first, ...upserts] = changes
  expect(first?.type === "page" && first.page.items.map((i) => i.type)).toEqual([
    "tool_call",
    "message",
  ])
  expect(first).toMatchObject({ page: { hasBefore: true, hasAfter: false } })
  expect(upserts.map((c) => c.type)).toEqual(["upsert", "upsert", "upsert", "upsert", "upsert"])
  expect(upserts[0]).toMatchObject({ item: { id: "m2", role: "user", text: "again" } })
})

test("an item reaches a watcher only after its events are in the database", async () => {
  const db = newDatabase()
  const checks = await withServer(db, [turn], [], (client) =>
    Effect.gen(function* () {
      const session = yield* client["session.create"]({ projectPath: "/p" })
      const stored = (sql: string, ...args: string[]) => db.prepare(sql).get(...args) !== undefined
      const watching = yield* forkWatch(
        client["transcript.watchItems"]({
          sessionId: session.id,
          before: 10,
        }),
        (stream) =>
          stream.pipe(
            Stream.drop(1),
            Stream.take(5),
            Stream.map((change) => {
              if (change.type !== "upsert") return false
              const { item } = change
              const row = stored("SELECT 1 FROM transcript_events WHERE id = ?", item.id)
              return item.type === "tool_call" && item.status === "done"
                ? row &&
                    stored(
                      "SELECT 1 FROM transcript_events WHERE session_id = ? AND type = 'tool_result'",
                      session.id,
                    )
                : row
            }),
            Stream.runCollect,
          ),
      )
      yield* client["session.sendMessage"]({ sessionId: session.id, messageId: "m1", text: "go" })
      return yield* Fiber.join(watching)
    }),
  )

  expect(checks).toEqual([true, true, true, true, true])
})

const delta = (kind: "assistant_text" | "thinking", text: string): HarnessOutput => ({
  type: "delta",
  kind,
  text,
})
const finished = (type: "assistant_text" | "thinking", text: string): HarnessOutput => ({
  type,
  text,
  raw: null,
})

const streamingTurn: readonly HarnessOutput[] = [
  { type: "status", status: "running", raw: null },
  delta("thinking", "Hm"),
  delta("thinking", "m."),
  finished("thinking", "Hmm."),
  delta("assistant_text", "Look"),
  delta("assistant_text", "ing."),
  finished("assistant_text", "Looking."),
  { type: "tool_call", toolCallId: "t1", name: "ls", input: {}, raw: null },
  { type: "tool_result", toolCallId: "t1", output: "a.txt", isError: false, raw: null },
  delta("assistant_text", "Found "),
  delta("assistant_text", "a.txt."),
  finished("assistant_text", "Found a.txt."),
  delta("assistant_text", "Done."),
  finished("assistant_text", "Done."),
  { type: "status", status: "idle", raw: null },
]

test("deltas reach a watcher under the id of the stored item, and are never stored", async () => {
  const db = newDatabase()
  const { changes, reloaded } = await withServer(db, [streamingTurn], [], (client) =>
    Effect.gen(function* () {
      const session = yield* client["session.create"]({ projectPath: "/p" })
      const watching = yield* forkWatch(
        client["transcript.watchItems"]({
          sessionId: session.id,
          before: 10,
        }),
        (stream) =>
          stream.pipe(
            Stream.takeUntil(
              (change) =>
                change.type === "upsert" &&
                change.item.type === "message" &&
                change.item.text.endsWith("Done."),
            ),
            Stream.runCollect,
          ),
      )
      yield* client["session.sendMessage"]({ sessionId: session.id, messageId: "m1", text: "go" })
      const changes = yield* Fiber.join(watching)
      return { changes, reloaded: yield* endOfTranscript(client, session.id) }
    }),
  )

  const deltas = changes.flatMap((change) => (change.type === "delta" ? [change] : []))
  expect(deltas.map((d) => d.text)).toEqual([
    "Hm",
    "m.",
    "Look",
    "ing.",
    "Found ",
    "a.txt.",
    "\n\nDone.",
  ])
  const items = reloaded.items
  expect(items.map((i) => [i.position, i.type === "message" ? i.text : i.type])).toEqual([
    [1, "go"],
    [3, "thinking"],
    [4, "Looking."],
    [5, "tool_call"],
    [7, "Found a.txt.\n\nDone."],
  ])
  for (const d of deltas) {
    const item = items.find((i) => i.id === d.itemId)
    expect(item).toMatchObject({ position: d.position, type: d.kind })
  }
  expect(new Set(deltas.map((d) => d.itemId)).size).toBe(3)

  const upserts = changes.flatMap((change) => (change.type === "upsert" ? [change.item] : []))
  expect(upserts.at(-1)).toEqual(items.at(-1))

  const rows = db.prepare("SELECT type, payload FROM transcript_events").all() as {
    type: string
    payload: string
  }[]
  expect(rows.map((r) => r.type)).not.toContain("delta")
  expect(
    rows.filter((r) => r.type === "assistant_text").map((r) => JSON.parse(r.payload).text),
  ).toEqual(["Looking.", "Found a.txt.", "Done."])
})

test("a status between a block's deltas and its finished event keeps the reserved id", async () => {
  const turnWithStatus: readonly HarnessOutput[] = [
    delta("assistant_text", "Hi"),
    { type: "status", status: "running", raw: null },
    finished("assistant_text", "Hi"),
  ]
  const { deltas, upsert } = await withServer(newDatabase(), [turnWithStatus], [], (client) =>
    Effect.gen(function* () {
      const session = yield* client["session.create"]({ projectPath: "/p" })
      const watching = yield* forkWatch(
        client["transcript.watchItems"]({
          sessionId: session.id,
          before: 10,
        }),
        (stream) =>
          stream.pipe(
            Stream.takeUntil(
              (c) => c.type === "upsert" && c.item.type === "message" && c.item.text === "Hi",
            ),
            Stream.runCollect,
          ),
      )
      yield* client["session.sendMessage"]({ sessionId: session.id, messageId: "m1", text: "go" })
      const changes = yield* Fiber.join(watching)
      return {
        deltas: changes.filter((c) => c.type === "delta"),
        upsert: changes.at(-1),
      }
    }),
  )

  expect(upsert).toMatchObject({ type: "upsert", item: { id: deltas[0]!.itemId } })
})

const running: HarnessOutput = { type: "status", status: "running", raw: null }
const idle: HarnessOutput = { type: "status", status: "idle", raw: null }
const said = (text: string): HarnessOutput => ({ type: "assistant_text", text, raw: null })

const statusOf = (client: Client, projectPath: string, sessionId: string) =>
  client["session.list"]({ projectPath }).pipe(
    Effect.map((sessions) => sessions.find((s) => s.id === sessionId)?.status),
  )

test("interrupting reaches the provider, stores an interruption, and the session is idle again", async () => {
  const interrupted: string[] = []
  const { id, page, status, before } = await withServer(
    newDatabase(),
    [[running, said("Working"), calledTool]],
    [],
    (client) =>
      Effect.gen(function* () {
        const session = yield* client["session.create"]({ projectPath: "/p" })
        const sent = yield* client["session.sendMessage"]({
          sessionId: session.id,
          messageId: "m1",
          text: "go",
        })
        yield* until(endOfTranscript(client, session.id), (p) => p.items.length === 3)
        const before = yield* statusOf(client, "/p", session.id)
        const returned = yield* client["session.interrupt"]({ sessionId: session.id })
        const status = yield* until(statusOf(client, "/p", session.id), (s) => s === "idle")
        const page = yield* until(endOfTranscript(client, session.id), (p) => p.items.length === 4)
        return { id: session.id, page, status, before: [sent.status, before, returned.id] }
      }),
    { interrupted },
  )

  expect(interrupted).toEqual([id])
  expect(before.slice(0, 2)).toEqual(["working", "working"])
  expect(page.items.map((item) => item.type)).toEqual([
    "message",
    "message",
    "tool_call",
    "interruption",
  ])
  expect(status).toBe("idle")
})

test("interrupting a session with no run does nothing, and an unknown session is not found", async () => {
  const interrupted: string[] = []
  const { session, error } = await withServer(
    newDatabase(),
    [],
    [],
    (client) =>
      Effect.gen(function* () {
        const created = yield* client["session.create"]({ projectPath: "/p" })
        return {
          session: yield* client["session.interrupt"]({ sessionId: created.id }),
          error: yield* Effect.flip(client["session.interrupt"]({ sessionId: "nope" })),
        }
      }),
    { interrupted },
  )

  expect(session.status).toBe("idle")
  expect(error._tag).toBe("SessionNotFound")
  expect(interrupted).toEqual([])
})

test("a harness error is stored as an error item and fails the session, and the next message starts a new run", async () => {
  const sent: ScriptedSend[] = []
  const { page, status, afterRetry } = await withServer(
    newDatabase(),
    [
      [running, said("Starting"), scriptedFailure("You are not logged in to Claude.")],
      [said("Back"), idle],
    ],
    sent,
    (client) =>
      Effect.gen(function* () {
        const session = yield* client["session.create"]({ projectPath: "/p" })
        yield* client["session.sendMessage"]({
          sessionId: session.id,
          messageId: "m1",
          text: "go",
        })
        const status = yield* until(statusOf(client, "/p", session.id), (s) => s === "failed")
        const page = yield* endOfTranscript(client, session.id)
        yield* client["session.sendMessage"]({
          sessionId: session.id,
          messageId: "m2",
          text: "again",
        })
        const afterRetry = yield* until(statusOf(client, "/p", session.id), (s) => s === "idle")
        return { page, status, afterRetry }
      }),
  )

  expect(status).toBe("failed")
  expect(page.items.map((item) => item.type)).toEqual(["message", "message", "error"])
  expect(page.items[2]).toMatchObject({ message: "You are not logged in to Claude." })
  expect(afterRetry).toBe("idle")
  expect(sent.map((s) => s.text)).toEqual(["go", "again"])
})

test.each([
  {
    title: "start",
    options: { startFailure: "Claude Code is not installed." },
    message: "Claude Code is not installed.",
  },
  { title: "take a message", options: {}, message: "The scripted harness has no turn left" },
])(
  "a harness that cannot $title stores the message and an error, and fails the session",
  async ({ options, message }) => {
    const { returned, page } = await withServer(
      newDatabase(),
      [],
      [],
      (client) =>
        Effect.gen(function* () {
          const session = yield* client["session.create"]({ projectPath: "/p" })
          const returned = yield* client["session.sendMessage"]({
            sessionId: session.id,
            messageId: "m1",
            text: "go",
          })
          return { returned, page: yield* endOfTranscript(client, session.id) }
        }),
      options,
    )

    expect(returned.status).toBe("failed")
    expect(page.items).toMatchObject([
      { id: "m1", role: "user", text: "go" },
      { type: "error", message },
    ])
  },
)

test("a message sent while a turn is still running reaches the provider", async () => {
  const sent: ScriptedSend[] = []
  const status = await withServer(newDatabase(), [[running, said("Working")]], sent, (client) =>
    Effect.gen(function* () {
      const session = yield* client["session.create"]({ projectPath: "/p" })
      yield* client["session.sendMessage"]({ sessionId: session.id, messageId: "m1", text: "go" })
      yield* until(endOfTranscript(client, session.id), (p) => p.items.length === 2)
      expect(yield* statusOf(client, "/p", session.id)).toBe("working")
      yield* client["session.sendMessage"]({
        sessionId: session.id,
        messageId: "m2",
        text: "also",
      })
      return yield* statusOf(client, "/p", session.id)
    }),
  )

  expect(sent.map((s) => s.text)).toEqual(["go", "also"])
  expect(status).toBe("working")
})

test("a new conversation the agent started because it would not resume here shows as a folder line", async () => {
  const restarted: HarnessOutput = { type: "conversation_restarted", history: true }
  const page = await withServer(newDatabase(), [[restarted, ...turn]], [], (client) =>
    Effect.gen(function* () {
      const session = yield* client["session.create"]({ projectPath: "/p" })
      yield* client["session.sendMessage"]({ sessionId: session.id, messageId: "m1", text: "go" })
      return yield* until(endOfTranscript(client, session.id), (p) =>
        p.items.some((item) => item.type === "working_folder"),
      )
    }),
  )

  expect(page.items.find((item) => item.type === "working_folder")).toMatchObject({
    path: "/p",
    cause: "new_conversation",
  })
})

test("the prompt the agent suggests after a turn is kept on the session until the next message", async () => {
  const suggestion: HarnessOutput = { type: "prompt_suggestion", text: "run the tests" }
  const { suggested, afterSend, afterTurn } = await withServer(
    newDatabase(),
    [[...turn, suggestion], turn],
    [],
    (client) =>
      Effect.gen(function* () {
        const session = yield* client["session.create"]({ projectPath: "/p" })
        const list = client["session.list"]({ projectPath: "/p" })
        yield* client["session.sendMessage"]({ sessionId: session.id, messageId: "m1", text: "go" })
        const [suggested] = yield* until(list, ([s]) => s?.promptSuggestion !== null)
        const afterSend = yield* client["session.sendMessage"]({
          sessionId: session.id,
          messageId: "m2",
          text: "again",
        })
        const [afterTurn] = yield* until(list, ([s]) => s?.status === "idle")
        return { suggested, afterSend, afterTurn }
      }),
  )

  expect(suggested?.promptSuggestion).toBe("run the tests")
  expect(afterSend.promptSuggestion).toBeNull()
  expect(afterTurn?.promptSuggestion).toBeNull()
})

test("with prompt suggestions turned off, the agent is not asked for one and a suggestion it sends is dropped", async () => {
  const starts: StartInput[] = []
  const suggestion: HarnessOutput = { type: "prompt_suggestion", text: "run the tests" }
  const listed = await withTestServer(
    (client) =>
      Effect.gen(function* () {
        yield* until(client["setting.get"]({ path: "agents.promptSuggestions" }), (on) => !on)
        const session = yield* client["session.create"]({ projectPath: "/p" })
        const list = client["session.list"]({ projectPath: "/p" })
        yield* client["session.sendMessage"]({ sessionId: session.id, messageId: "m1", text: "go" })
        yield* untilItems(client, session.id, 4)
        return yield* list
      }),
    {
      db: newDatabase(),
      turns: [[...turn, suggestion]],
      scripted: scriptedOptions([], { starts }),
      settings: ['{ "agents": { "promptSuggestions": false } }'],
    },
  )

  expect(starts.map((s) => s.promptSuggestions)).toEqual([false])
  expect(listed[0]?.promptSuggestion).toBeNull()
})

test("with Claude's thinking turned off, a run starts without asking for its thinking text", async () => {
  const starts: StartInput[] = []
  await withTestServer(
    (client) =>
      Effect.gen(function* () {
        yield* until(client["setting.get"]({ path: "claude.showThinking" }), (on) => !on)
        const session = yield* client["session.create"]({ projectPath: "/p" })
        yield* client["session.sendMessage"]({ sessionId: session.id, messageId: "m1", text: "go" })
        yield* untilItems(client, session.id, 4)
      }),
    {
      db: newDatabase(),
      turns: [turn],
      scripted: scriptedOptions([], { starts }),
      settings: ['{ "claude": { "showThinking": false } }'],
    },
  )

  expect(starts.map((s) => s.thinkingText)).toEqual([false])
})

test("watching a project's sessions streams each status and title change, and a status keeps the time it changed until it changes again", async () => {
  const changes = await withServer(newDatabase(), [turn], [], (client) =>
    Effect.gen(function* () {
      const session = yield* client["session.create"]({ projectPath: "/p" })
      yield* client["session.create"]({ projectPath: "/other" })
      const watching = yield* forkWatch(client["session.watch"]({ projectPath: "/p" }), (stream) =>
        stream.pipe(
          Stream.filter((change) => change._tag === "changed"),
          Stream.map((change) => change.session),
          Stream.takeUntil((s) => s.status === "idle" && s.title === "go"),
          Stream.runCollect,
        ),
      )
      yield* client["session.sendMessage"]({ sessionId: session.id, messageId: "m1", text: "go" })
      return yield* Fiber.join(watching)
    }),
  )
  const changedAt = (status: string) =>
    new Set(
      changes
        .filter((s) => s.status === status && s.title === "go")
        .map((s) => s.statusChangedAt.epochMilliseconds),
    )

  expect(changes[0]).toMatchObject({ status: "idle", title: "New session" })
  expect(changes[1]).toMatchObject({ status: "working", title: "go" })
  expect(changes.at(-1)).toMatchObject({ status: "idle", projectPath: "/p" })
  expect(new Set(changes.map((s) => s.projectPath))).toEqual(new Set(["/p"]))
  expect(changes[0]!.statusChangedAt).toEqual(changes[0]!.createdAt)
  expect(changes.filter((s) => s.status === "working").length).toBeGreaterThan(1)
  expect(changedAt("working").size).toBe(1)
  expect([...changedAt("idle")][0]).toBeGreaterThanOrEqual([...changedAt("working")][0]!)
})

test("a session left working by a previous server is idle again after a restart", async () => {
  const db = newDatabase()
  const id = await withServer(db, [[running, said("Working")]], [], (client) =>
    Effect.gen(function* () {
      const session = yield* client["session.create"]({ projectPath: "/p" })
      yield* client["session.sendMessage"]({ sessionId: session.id, messageId: "m1", text: "go" })
      return session.id
    }),
  )
  expect(db.prepare("SELECT status FROM sessions WHERE id = ?").get(id)).toEqual({
    status: "working",
  })

  const status = await withServer(db, [], [], (client) => statusOf(client, "/p", id))

  expect(status).toBe("idle")
})

test("closing the server closes the agent of every run", async () => {
  const closed: string[] = []
  const id = await withServer(
    newDatabase(),
    [[running, said("Working"), calledTool]],
    [],
    (client) =>
      Effect.gen(function* () {
        const session = yield* client["session.create"]({ projectPath: "/p" })
        yield* client["session.sendMessage"]({
          sessionId: session.id,
          messageId: "m1",
          text: "go",
        })
        expect(closed).toEqual([])
        return session.id
      }),
    { closed },
  )

  expect(closed).toEqual([id])
})

test("a run started by one client is seen, interrupted and continued by another, and keeps its status", async () => {
  const sent: ScriptedSend[] = []
  const interrupted: string[] = []
  const db = newDatabase()
  const outcome = await Effect.runPromise(
    Effect.gen(function* () {
      const services = yield* Layer.build(
        layerServices.pipe(
          Layer.provideMerge(
            Layer.mergeAll(
              Layer.succeed(Database)(db),
              Layer.succeed(ImageFolder)({ path: mkdtempSync(join(tmpdir(), "ivin-images-")) }),
              Layer.succeed(FileFolder)({ path: mkdtempSync(join(tmpdir(), "ivin-files-")) }),
              Layer.succeed(ProjectIconFolder)({
                path: mkdtempSync(join(tmpdir(), "ivin-project-icons-")),
              }),
              Layer.succeed(WorkingFolderRoot)({
                path: mkdtempSync(join(tmpdir(), "ivin-worktrees-")),
              }),
              layerKeybindingsFileOf([]),
              layerSettingsFileOf([]),
              layerHarnesses([
                layerScripted([[running, said("Working"), calledTool], [said("Noted")]], {
                  sent,
                  interrupted,
                }),
              ]),
            ),
          ),
        ),
      )
      const connection = handlers.pipe(
        Layer.provide(Layer.succeedContext(services)),
        Layer.provide(Layer.succeed(ServerInfo)(testServerInfo)),
      )
      const as = <A, E>(use: (client: Client) => Effect.Effect<A, E>) =>
        makeClient().pipe(Effect.flatMap(use), Effect.provide(connection))

      const id = yield* as((a) =>
        Effect.gen(function* () {
          const session = yield* a["session.create"]({ projectPath: "/p" })
          yield* a["session.sendMessage"]({ sessionId: session.id, messageId: "m1", text: "go" })
          yield* until(endOfTranscript(a, session.id), (p) => p.items.length === 3)
          return session.id
        }),
      )
      return yield* as((b) =>
        Effect.gen(function* () {
          const status = yield* statusOf(b, "/p", id)
          yield* b["session.interrupt"]({ sessionId: id })
          yield* until(endOfTranscript(b, id), (p) => p.items.length === 4)
          yield* b["session.sendMessage"]({ sessionId: id, messageId: "m2", text: "more" })
          const page = yield* until(endOfTranscript(b, id), (p) => p.items.length === 6)
          return { id, status, page }
        }),
      )
    }).pipe(Effect.scoped),
  )

  expect(outcome.status).toBe("working")
  expect(interrupted).toEqual([outcome.id])
  expect(sent.map((s) => s.text)).toEqual(["go", "more"])
  expect(outcome.page.items.map((i) => i.type)).toEqual([
    "message",
    "message",
    "tool_call",
    "interruption",
    "message",
    "message",
  ])
})

test("watching a project's sessions starts with every current session of the project", async () => {
  const { current, listed } = await withServer(newDatabase(), [], [], (client) =>
    Effect.gen(function* () {
      yield* client["session.create"]({ projectPath: "/p" })
      yield* client["session.create"]({ projectPath: "/p" })
      yield* client["session.create"]({ projectPath: "/other" })
      return {
        current: yield* client["session.watch"]({ projectPath: "/p" }).pipe(
          Stream.filter((change) => change._tag === "changed"),
          Stream.map((change) => change.session),
          Stream.take(2),
          Stream.runCollect,
        ),
        listed: yield* client["session.list"]({ projectPath: "/p" }),
      }
    }),
  )

  expect(new Set(current.map((s) => s.id))).toEqual(new Set(listed.map((s) => s.id)))
})

test("closing the server closes every run at once, not one after the other", async () => {
  const closed: string[] = []
  const started = await withServer(
    newDatabase(),
    [[running], [running], [running], [running]],
    [],
    (client) =>
      Effect.gen(function* () {
        for (const n of [1, 2, 3, 4]) {
          const session = yield* client["session.create"]({ projectPath: "/p" })
          yield* client["session.sendMessage"]({
            sessionId: session.id,
            messageId: `m${n}`,
            text: "go",
          })
        }
        return Date.now()
      }),
    { closed, closeDelay: "150 millis" },
  )

  expect(closed).toHaveLength(4)
  expect(Date.now() - started).toBeLessThan(450)
})

test("a session resumes with the provider session id stored by an earlier server, and its events append", async () => {
  const db = newDatabase()
  const starts: StartInput[] = []
  const sessionId = await withServer(
    db,
    [turn],
    [],
    (client) =>
      Effect.gen(function* () {
        const session = yield* client["session.create"]({ projectPath: "/p" })
        yield* client["session.sendMessage"]({
          sessionId: session.id,
          messageId: "m1",
          text: "go",
        })
        yield* untilItems(client, session.id, 4)
        const [listed] = yield* client["session.list"]({ projectPath: "/p" })
        expect(listed?.providerSessionId).toBe(`scripted-${session.id}`)
        return session.id
      }),
    { starts },
  )
  expect(starts.map((s) => s.providerSessionId)).toEqual([null])

  const page = await withServer(
    db,
    [turn],
    [],
    (client) =>
      Effect.gen(function* () {
        yield* client["session.sendMessage"]({ sessionId, messageId: "m2", text: "again" })
        return yield* untilItems(client, sessionId, 8)
      }),
    { starts },
  )

  expect(starts.map((s) => s.providerSessionId)).toEqual([null, `scripted-${sessionId}`])
  expect(page.items.map((i) => i.position)).toEqual([1, 3, 4, 6, 8, 10, 11, 13])
  expect(page.items[0]).toMatchObject({ id: "m1", text: "go" })
  expect(page.items[4]).toMatchObject({ id: "m2", text: "again" })
})

const approvalTurn: readonly HarnessOutput[] = [
  { type: "status", status: "running", raw: null },
  { type: "assistant_text", text: "Looking.", raw: null },
  {
    type: "approval_request",
    requestId: "r1",
    toolCallId: "t1",
    name: "ls",
    input: { path: "." },
    raw: null,
  },
  { type: "tool_call", toolCallId: "t1", name: "ls", input: { path: "." }, raw: null },
  { type: "tool_result", toolCallId: "t1", output: "a.txt", isError: false, raw: null },
  { type: "assistant_text", text: "Found a.txt.", raw: null },
  { type: "status", status: "idle", raw: null },
]

const untilStatus = (client: Client, sessionId: string, status: string) =>
  until(statusOf(client, "/p", sessionId), (current) => current === status)

const askAndAnswer = async (allow: boolean) => {
  const db = newDatabase()
  const responded: ApprovalDecision[] = []
  const page = await withServer(
    db,
    [approvalTurn],
    [],
    (client) =>
      Effect.gen(function* () {
        const session = yield* client["session.create"]({ projectPath: "/p" })
        yield* client["session.sendMessage"]({
          sessionId: session.id,
          messageId: "m1",
          text: "go",
        })
        yield* untilStatus(client, session.id, "waiting")
        yield* client["session.answerApproval"]({
          sessionId: session.id,
          requestId: "r1",
          allow,
        })
        return yield* untilItems(client, session.id, 5)
      }),
    { responded },
  )
  const decisions = db
    .prepare("SELECT payload FROM transcript_events WHERE type = 'approval_decision'")
    .all() as { payload: string }[]
  return { page, responded, decisions: decisions.map((d) => JSON.parse(d.payload)) }
}

test("allowing a request stores the decision, tells the harness and lets the turn finish", async () => {
  const { page, responded, decisions } = await askAndAnswer(true)

  expect(decisions).toEqual([{ type: "approval_decision", requestId: "r1", allow: true }])
  expect(page.items.find((item) => item.type === "approval")).toMatchObject({
    requestId: "r1",
    decision: "allow",
  })
  expect(responded).toEqual([{ requestId: "r1", allow: true }])
  expect(page.items.at(-1)).toMatchObject({ text: "Found a.txt." })
})

test("denying a request stores the decision and tells the harness", async () => {
  const { page, responded, decisions } = await askAndAnswer(false)

  expect(decisions).toMatchObject([{ requestId: "r1", allow: false }])
  expect(page.items.find((item) => item.type === "approval")).toMatchObject({ decision: "deny" })
  expect(responded).toEqual([{ requestId: "r1", allow: false }])
})

test("a session waits for approval while a request is open, then goes back to working and idle", async () => {
  const statuses = await withServer(newDatabase(), [approvalTurn], [], (client) =>
    Effect.gen(function* () {
      const session = yield* client["session.create"]({ projectPath: "/p" })
      yield* client["session.sendMessage"]({ sessionId: session.id, messageId: "m1", text: "go" })
      yield* untilStatus(client, session.id, "waiting")
      const waiting = yield* statusOf(client, "/p", session.id)
      yield* client["session.answerApproval"]({
        sessionId: session.id,
        requestId: "r1",
        allow: true,
      })
      yield* untilStatus(client, session.id, "idle")
      return [waiting, yield* statusOf(client, "/p", session.id)]
    }),
  )

  expect(statuses).toEqual(["waiting", "idle"])
})

test("answering a request that is not open fails, and so does an unknown session", async () => {
  const errors = await withServer(newDatabase(), [approvalTurn], [], (client) =>
    Effect.gen(function* () {
      const session = yield* client["session.create"]({ projectPath: "/p" })
      const idle = yield* Effect.flip(
        client["session.answerApproval"]({ sessionId: session.id, requestId: "r1", allow: true }),
      )
      yield* client["session.sendMessage"]({ sessionId: session.id, messageId: "m1", text: "go" })
      yield* untilStatus(client, session.id, "waiting")
      const unknown = yield* Effect.flip(
        client["session.answerApproval"]({ sessionId: session.id, requestId: "zz", allow: true }),
      )
      const missing = yield* Effect.flip(
        client["session.answerApproval"]({ sessionId: "nope", requestId: "r1", allow: true }),
      )
      return [idle._tag, unknown._tag, missing._tag]
    }),
  )

  expect(errors).toEqual(["ApprovalNotOpen", "ApprovalNotOpen", "SessionNotFound"])
})

test("two concurrent answers to one request give one decision and one ApprovalNotOpen", async () => {
  const db = newDatabase()
  const responded: ApprovalDecision[] = []
  const results = await withServer(
    db,
    [approvalTurn],
    [],
    (client) =>
      Effect.gen(function* () {
        const session = yield* client["session.create"]({ projectPath: "/p" })
        yield* client["session.sendMessage"]({
          sessionId: session.id,
          messageId: "m1",
          text: "go",
        })
        yield* untilStatus(client, session.id, "waiting")
        const answer = client["session.answerApproval"]({
          sessionId: session.id,
          requestId: "r1",
          allow: true,
        })
        const exits = yield* Effect.all([Effect.exit(answer), Effect.exit(answer)], {
          concurrency: "unbounded",
        })
        yield* untilStatus(client, session.id, "idle")
        return exits.map((exit) => exit._tag)
      }),
    { responded },
  )

  expect(results.toSorted()).toEqual(["Failure", "Success"])
  expect(responded).toEqual([{ requestId: "r1", allow: true }])
  const decisions = db.prepare("SELECT 1 FROM transcript_events WHERE type = 'approval_decision'")
  expect(decisions.all()).toHaveLength(1)
})

test("answering an approval puts a session that waited back to working until the turn ends", async () => {
  const turnThatKeepsRunning: readonly HarnessOutput[] = [
    { type: "status", status: "running", raw: null },
    { ...approvalTurn[2]! },
    { type: "assistant_text", text: "Carrying on.", raw: null },
  ]
  const statuses = await withServer(newDatabase(), [turnThatKeepsRunning], [], (client) =>
    Effect.gen(function* () {
      const session = yield* client["session.create"]({ projectPath: "/p" })
      yield* client["session.sendMessage"]({ sessionId: session.id, messageId: "m1", text: "go" })
      yield* untilStatus(client, session.id, "waiting")
      const answered = yield* client["session.answerApproval"]({
        sessionId: session.id,
        requestId: "r1",
        allow: true,
      })
      yield* until(endOfTranscript(client, session.id), (p) => p.items.length === 3)
      return [answered.status, yield* statusOf(client, "/p", session.id)]
    }),
  )

  expect(statuses).toEqual(["working", "working"])
})
