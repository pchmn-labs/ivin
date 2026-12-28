import type { TranscriptItem } from "@ivin/contracts/transcript"
import { DateTime, Effect, Layer } from "effect"
import { DatabaseSync } from "node:sqlite"
import { expect, test } from "vitest"
import { Database } from "../../../shared/adapters/database.ts"
import { runMigrations } from "../../../shared/adapters/migrations.ts"
import { TranscriptStore } from "../usecases/transcript-store.ts"
import { layerSqliteTranscriptStore } from "./sqlite-transcript-store.ts"

const itemsAt = (positions: readonly number[]): TranscriptItem[] =>
  positions.map((position, i) => ({
    id: `i${i}`,
    sessionId: "s1",
    position,
    at: 0,
    type: "thinking",
    text: "",
  }))

const pageOf = (
  items: readonly TranscriptItem[],
  position: number | null,
  before: number,
  after: number,
) => {
  const db = new DatabaseSync(":memory:")
  Effect.runSync(runMigrations(db))
  return Effect.runSync(
    Effect.gen(function* () {
      const store = yield* TranscriptStore
      yield* store.ensureItems("s1", 1, () => ({ items, openMessageId: null }))
      return yield* store.itemsPage("s1", position, before, after)
    }).pipe(
      Effect.provide(layerSqliteTranscriptStore.pipe(Layer.provide(Layer.succeed(Database)(db)))),
    ),
  )
}

const ten = itemsAt(Array.from({ length: 10 }, (_, i) => (i + 1) * 2))
const ids = (page: { items: readonly TranscriptItem[] }) => page.items.map((item) => item.id)

test("a null position pages the end of the transcript", () => {
  const page = pageOf(ten, null, 3, 5)

  expect(ids(page)).toEqual(["i7", "i8", "i9"])
  expect(page).toMatchObject({ hasBefore: true, hasAfter: false })
})

test("a position pages around the first item at or after it", () => {
  const page = pageOf(ten, 9, 2, 2)

  expect(ids(page)).toEqual(["i2", "i3", "i4", "i5"])
  expect(page).toMatchObject({ hasBefore: true, hasAfter: true })
})

test("a small transcript comes back whole with nothing before or after", () => {
  const page = pageOf(ten.slice(0, 2), null, 50, 50)

  expect(ids(page)).toEqual(["i0", "i1"])
  expect(page).toMatchObject({ hasBefore: false, hasAfter: false })
})

test("a page leaves out a subagent's steps, which load with its task", () => {
  const steps = itemsAt([1, 3, 5, 7]).map((item, i) =>
    i % 2 === 0 ? item : { ...item, id: `step${i}`, parentToolCallId: "agent" },
  )
  const page = pageOf(steps, null, 1, 0)

  expect(ids(page)).toEqual(["i2"])
  expect(page).toMatchObject({ hasBefore: true, hasAfter: false })
})

test("an empty transcript gives an empty page", () => {
  expect(pageOf([], null, 5, 5)).toEqual({ items: [], hasBefore: false, hasAfter: false })
})

const eventAt = (id: string, sequence: number) => ({
  id,
  sessionId: "s1",
  sequence,
  at: DateTime.makeUnsafe(5_000),
  type: "interruption" as const,
})

const lastActivity = (db: DatabaseSync) =>
  (
    db.prepare("SELECT last_activity_at AS at FROM sessions WHERE id = 's1'").get() as {
      at: number
    }
  ).at

test("an event and the session's activity time are written in one transaction", () => {
  const db = new DatabaseSync(":memory:")
  Effect.runSync(runMigrations(db))
  db.prepare(
    `INSERT INTO sessions (id, project_path, working_folder, title, harness, model, effort,
       permission_mode, status, status_changed_at, created_at, last_activity_at)
     VALUES ('s1', '/p', '/p', 't', 'scripted', 'm', 'e', 'p', 'idle', 1, 1, 1)`,
  ).run()
  const change = { items: [], openMessageId: null }
  const run = (id: string, sequence: number, touchedAt: DateTime.Utc | null) =>
    Effect.runSync(
      Effect.gen(function* () {
        yield* (yield* TranscriptStore).append(eventAt(id, sequence), change, touchedAt)
      }).pipe(
        Effect.provide(layerSqliteTranscriptStore.pipe(Layer.provide(Layer.succeed(Database)(db)))),
      ),
    )

  run("e1", 1, DateTime.makeUnsafe(9_000))
  expect(lastActivity(db)).toBe(9_000)

  expect(() => run("e1", 2, DateTime.makeUnsafe(12_000))).toThrow()
  expect(lastActivity(db)).toBe(9_000)
})

const toolCall = (i: number, status: "running" | "done", parentToolCallId?: string) =>
  ({
    id: `c${i}`,
    sessionId: "s1",
    position: i,
    at: 0,
    type: "tool_call",
    toolCallId: `t${i}`,
    name: "Read",
    kind: "read",
    input: {},
    status,
    output: null,
    ...(parentToolCallId === undefined ? {} : { parentToolCallId }),
  }) as TranscriptItem

test("a session with 30k tool calls finds its running items and a task's steps through indexes", () => {
  const items = Array.from({ length: 30_000 }, (_, i) =>
    toolCall(i, i % 10_000 === 0 ? "running" : "done", i % 1000 === 1 ? "agent" : undefined),
  )
  const db = new DatabaseSync(":memory:")
  Effect.runSync(runMigrations(db))
  const plans: string[] = []
  const recording = new Proxy(db, {
    get: (target, key) =>
      key === "prepare"
        ? (sql: string) => {
            if (/parent_tool_call_id = \?|status = 'running'/.test(sql))
              for (const row of db
                .prepare(`EXPLAIN QUERY PLAN ${sql}`)
                .all(...(sql.includes("parent_tool_call_id = ?") ? ["s1", "agent"] : ["s1"])))
                plans.push(String((row as { detail: string }).detail))
            return target.prepare(sql)
          }
        : Reflect.get(target, key).bind(target),
  })
  const { state, steps } = Effect.runSync(
    Effect.gen(function* () {
      const store = yield* TranscriptStore
      yield* store.ensureItems("s1", 1, () => ({ items, openMessageId: null }))
      return {
        state: yield* store.itemState("s1"),
        steps: yield* store.itemsOfTask("s1", "agent"),
      }
    }).pipe(
      Effect.provide(
        layerSqliteTranscriptStore.pipe(Layer.provide(Layer.succeed(Database)(recording))),
      ),
    ),
  )

  expect([...state.openToolCalls.keys()]).toEqual(["t0", "t10000", "t20000"])
  expect(steps.map((item) => item.id)).toEqual(
    items.filter((item) => item.id !== undefined && "parentToolCallId" in item).map((i) => i.id),
  )
  expect(plans.length).toBeGreaterThan(0)
  expect(plans.filter((plan) => plan.startsWith("SCAN"))).toEqual([])
})

test("a project's last user messages are found through indexes, without reading other projects' events", () => {
  const db = new DatabaseSync(":memory:")
  Effect.runSync(runMigrations(db))
  const plans: string[] = []
  const recording = new Proxy(db, {
    get: (target, key) =>
      key === "prepare"
        ? (sql: string) => {
            if (/project_path = \?/.test(sql))
              for (const row of db
                .prepare(`EXPLAIN QUERY PLAN ${sql}`)
                .all(...(sql.includes("LIMIT ?") ? ["/p", 200] : ["/p"])))
                plans.push(String((row as { detail: string }).detail))
            return target.prepare(sql)
          }
        : Reflect.get(target, key).bind(target),
  })
  Effect.runSync(
    Effect.gen(function* () {
      yield* (yield* TranscriptStore).lastUserMessages("/p", 200)
    }).pipe(
      Effect.provide(
        layerSqliteTranscriptStore.pipe(Layer.provide(Layer.succeed(Database)(recording))),
      ),
    ),
  )

  expect(plans.length).toBeGreaterThan(0)
  expect(
    plans.filter((plan) => /^SCAN (e|transcript_events|images|s|sessions)\b/.test(plan)),
  ).toEqual([])
})

test("a session's user messages are read through their partial index in a database without statistics", () => {
  const db = new DatabaseSync(":memory:")
  Effect.runSync(runMigrations(db))
  const plans: string[] = []
  const recording = new Proxy(db, {
    get: (target, key) =>
      key === "prepare"
        ? (sql: string) => {
            if (/FROM transcript_events\b[^]*type = 'user_message'/.test(sql))
              for (const row of db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all("s1"))
                plans.push(String((row as { detail: string }).detail))
            return target.prepare(sql)
          }
        : Reflect.get(target, key).bind(target),
  })
  Effect.runSync(
    Effect.gen(function* () {
      yield* (yield* TranscriptStore).userMessages("s1")
    }).pipe(
      Effect.provide(
        layerSqliteTranscriptStore.pipe(Layer.provide(Layer.succeed(Database)(recording))),
      ),
    ),
  )

  expect(plans.join("\n")).toContain("user_messages_by_session")
})

const storeWithEvents = (rows: readonly { readonly type: string; readonly payload: object }[]) => {
  const db = new DatabaseSync(":memory:")
  Effect.runSync(runMigrations(db))
  db.exec(
    `INSERT INTO sessions (id, project_path, working_folder, title, harness, model, effort,
       permission_mode, status, status_changed_at, created_at, last_activity_at)
     VALUES ('s1', '/p', '/p', 't', 'scripted', 'm', 'e', 'p', 'idle', 1, 1, 1)`,
  )
  const insert = db.prepare(
    "INSERT INTO transcript_events (id, session_id, sequence, type, at, payload) VALUES (?, 's1', ?, ?, 1, ?)",
  )
  rows.forEach(({ type, payload }, i) =>
    insert.run(`e${i + 1}`, i + 1, type, JSON.stringify(payload)),
  )
  const page = (type: string | null, after: number | null, limit: number) =>
    Effect.runSync(
      Effect.gen(function* () {
        return yield* (yield* TranscriptStore).eventsPage("s1", { type, after, limit })
      }).pipe(
        Effect.provide(layerSqliteTranscriptStore.pipe(Layer.provide(Layer.succeed(Database)(db)))),
      ),
    )
  const everyPage = (type: string | null, limit: number) => {
    const pages: string[][] = []
    let after: number | null = null
    do {
      const { events, next } = page(type, after, limit)
      pages.push(events.map((event) => event.id))
      after = next
    } while (after !== null)
    return pages
  }
  return { db, everyPage }
}

const interrupted = { type: "interruption", payload: {} }
const text = (value: string) => ({ type: "assistant_text", payload: { text: value } })

test("a session's events are read page by page, each once and in order, with and without a type", () => {
  const { everyPage } = storeWithEvents([
    text("a"),
    interrupted,
    text("b"),
    text("c"),
    interrupted,
    text("d"),
  ])

  expect(everyPage(null, 4)).toEqual([
    ["e1", "e2", "e3", "e4"],
    ["e5", "e6"],
  ])
  expect(everyPage("assistant_text", 2)).toEqual([
    ["e1", "e3"],
    ["e4", "e6"],
  ])
  expect(everyPage("error", 2)).toEqual([[]])
})

test("a page whose events cannot be decoded still leads to the next one", () => {
  const broken = { type: "assistant_text", payload: { text: 1 } }
  const { everyPage } = storeWithEvents([broken, broken, text("a")])

  expect(everyPage(null, 2)).toEqual([[], ["e3"]])
})

test("a page of large events ends before its limit", () => {
  const large = text("x".repeat(600_000))
  const { everyPage } = storeWithEvents([large, large, large])

  expect(everyPage(null, 100)).toEqual([["e1", "e2"], ["e3"]])
})
