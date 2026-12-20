import { SessionRpcs } from "@ivin/contracts/session"
import { type HarnessOutput, TranscriptRpcs } from "@ivin/contracts/transcript"
import {
  scriptedRead,
  type ScriptedElement,
  type ScriptedOptions,
  type StartInput,
} from "@ivin/harness"
import { Effect, Fiber, Layer } from "effect"
import type { DatabaseSync } from "node:sqlite"
import { expect, test } from "vitest"
import { layerSessionServices, sessionHandlers } from "./handlers/session.ts"
import { transcriptHandlers } from "./handlers/transcript.ts"
import {
  askedApproval,
  calledTool,
  idle,
  itemsOf,
  running,
  said,
  sessionOf,
  typesOf,
  untilClosed,
  untilSession,
} from "./test-scripts.ts"
import { type ClientOf, newDatabase, testServerFor } from "./test-server.ts"
import { until } from "./test-waits.ts"

const SessionDropTurnRpcs = SessionRpcs.merge(TranscriptRpcs)
type Client = ClientOf<typeof SessionDropTurnRpcs>
const { withServer: withTestServer } = testServerFor(
  SessionDropTurnRpcs,
  Layer.mergeAll(sessionHandlers, transcriptHandlers),
  layerSessionServices,
)

const withServer = <A, E>(
  db: DatabaseSync,
  turns: readonly (readonly ScriptedElement[])[],
  use: (client: Client) => Effect.Effect<A, E>,
  options: ScriptedOptions = {},
) => withTestServer(use, { db, turns, scripted: { reportSession: true, ...options } })

const read = (messageId: string): HarnessOutput => ({ type: "message_read", messageId })

const shown = (client: Client, sessionId: string) =>
  itemsOf(client, sessionId).pipe(
    Effect.map((items) =>
      items.map((item) => (item.type === "message" ? `${item.role}:${item.text}` : item.type)),
    ),
  )

const untilSaid = (client: Client, sessionId: string, text: string) =>
  until(shown(client, sessionId), (items) => items.includes(`assistant:${text}`))

test("interrupting with messages waiting gives them back and lets the turn go on", async () => {
  const interrupted: string[] = []
  const outcome = await withServer(
    newDatabase(),
    [[running, askedApproval, scriptedRead, idle]],
    (client) =>
      Effect.gen(function* () {
        const { id } = yield* client["session.create"]({ projectPath: "/p" })
        yield* client["session.sendMessage"]({ sessionId: id, messageId: "m1", text: "go" })
        yield* untilSession(client, id, (s) => s.status === "waiting")
        yield* client["session.sendMessage"]({ sessionId: id, messageId: "m2", text: "two" })
        yield* client["session.sendMessage"]({ sessionId: id, messageId: "m3", text: "three" })
        const withdrawn = yield* client["session.interrupt"]({ sessionId: id })
        yield* client["session.answerApproval"]({ sessionId: id, requestId: "r1", allow: true })
        yield* untilSession(client, id, (s) => s.status === "idle")
        return { id, withdrawn, items: yield* shown(client, id) }
      }),
    { interrupted },
  )

  expect(interrupted).toEqual([])
  expect(outcome.withdrawn.status).toBe("waiting")
  expect(outcome.withdrawn.pendingMessages).toEqual([])
  expect(outcome.withdrawn.unreadMessages.map((m) => m.text)).toEqual(["two", "three"])
  expect(outcome.items).toEqual(["user:go", "approval"])
})

test("interrupting a turn that has only thought and written drops it and gives its prompt back", async () => {
  const closed: string[] = []
  const starts: StartInput[] = []
  const db = newDatabase()
  const outcome = await withServer(
    db,
    [
      [running, said("one"), idle],
      [running, { type: "thinking", text: "hmm", raw: null }, said("partial")],
      [read("m3"), running, said("three"), idle],
    ],
    (client) =>
      Effect.gen(function* () {
        const { id } = yield* client["session.create"]({ projectPath: "/p" })
        yield* client["session.sendMessage"]({ sessionId: id, messageId: "m1", text: "first" })
        yield* untilSaid(client, id, "one")
        yield* untilSession(client, id, (s) => s.status === "idle")
        yield* client["session.sendMessage"]({ sessionId: id, messageId: "m2", text: "second" })
        yield* untilSaid(client, id, "partial")
        yield* client["session.interrupt"]({ sessionId: id })
        yield* untilClosed(closed, id)
        const dropped = yield* sessionOf(client, id)
        const afterDrop = yield* shown(client, id)
        yield* client["session.sendMessage"]({ sessionId: id, messageId: "m3", text: "again" })
        yield* untilSaid(client, id, "three")
        return { id, dropped, afterDrop, items: yield* shown(client, id) }
      }),
    { closed, starts },
  )

  expect(outcome.dropped.status).toBe("idle")
  expect(outcome.dropped.unreadMessages).toEqual([{ id: "m2", text: "second", images: [] }])
  expect(outcome.afterDrop).toEqual(["user:first", "assistant:one"])
  expect(typesOf(db, outcome.id)).not.toContain("interruption")
  expect(starts.map((start) => start.dropTurn)).toEqual([null, "m2"])
  expect(outcome.items).toEqual(["user:first", "assistant:one", "user:again", "assistant:three"])
})

test("the agent resumes without a dropped turn until it reads a message, across restarts", async () => {
  const db = newDatabase()
  const id = await withServer(db, [[running, said("partial")]], (client) =>
    Effect.gen(function* () {
      const { id } = yield* client["session.create"]({ projectPath: "/p" })
      yield* client["session.sendMessage"]({ sessionId: id, messageId: "m1", text: "first" })
      yield* untilSaid(client, id, "partial")
      yield* client["session.interrupt"]({ sessionId: id })
      yield* untilSession(client, id, (s) => s.unreadMessages.length === 1)
      return id
    }),
  )

  const sendAfterRestart = (messageId: string, turn: readonly ScriptedElement[]) => {
    const starts: StartInput[] = []
    return withServer(
      db,
      [turn],
      (client) =>
        Effect.gen(function* () {
          yield* client["session.sendMessage"]({ sessionId: id, messageId, text: messageId })
          yield* untilSaid(client, id, `${messageId} done`)
        }),
      { starts },
    ).then(() => starts.map((start) => start.dropTurn))
  }

  expect(await sendAfterRestart("m2", [read("m2"), running, said("m2 done"), idle])).toEqual(["m1"])
  expect(await sendAfterRestart("m3", [running, said("m3 done"), idle])).toEqual([null])
})

test("interrupting a turn once the agent has called a tool stops it and keeps it", async () => {
  const outcome = await withServer(
    newDatabase(),
    [[running, said("let me look"), calledTool]],
    (client) =>
      Effect.gen(function* () {
        const { id } = yield* client["session.create"]({ projectPath: "/p" })
        yield* client["session.sendMessage"]({ sessionId: id, messageId: "m1", text: "go" })
        yield* until(shown(client, id), (items) => items.includes("tool_call"))
        yield* client["session.interrupt"]({ sessionId: id })
        const items = yield* until(shown(client, id), (items) => items.at(-1) === "interruption")
        return { items, session: yield* untilSession(client, id, (s) => s.status === "idle") }
      }),
  )

  expect(outcome.items).toEqual(["user:go", "assistant:let me look", "tool_call", "interruption"])
  expect(outcome.session.unreadMessages).toEqual([])
})

test("a drop the client stops waiting for still gives the prompt back and leaves the session idle", async () => {
  const closed: string[] = []
  const session = await withServer(
    newDatabase(),
    [[running, said("partial")]],
    (client) =>
      Effect.gen(function* () {
        const { id } = yield* client["session.create"]({ projectPath: "/p" })
        yield* client["session.sendMessage"]({ sessionId: id, messageId: "m1", text: "go" })
        yield* untilSaid(client, id, "partial")
        yield* client["session.interrupt"]({ sessionId: id }).pipe(
          Effect.timeout("50 millis"),
          Effect.ignore,
        )
        return yield* until(sessionOf(client, id), (s) => s.unreadMessages.length === 1, 600)
      }),
    { closed, closeDelay: "300 millis" },
  )

  expect(closed).toHaveLength(1)
  expect(session.status).toBe("idle")
})

test("a dropped turn gives its prompt back before the agent's process has exited", async () => {
  const closed: string[] = []
  const outcome = await withServer(
    newDatabase(),
    [[running, said("partial")]],
    (client) =>
      Effect.gen(function* () {
        const { id } = yield* client["session.create"]({ projectPath: "/p" })
        yield* client["session.sendMessage"]({ sessionId: id, messageId: "m1", text: "go" })
        yield* untilSaid(client, id, "partial")
        const interrupt = yield* client["session.interrupt"]({ sessionId: id }).pipe(
          Effect.forkChild,
        )
        const session = yield* untilSession(client, id, (s) => s.unreadMessages.length === 1)
        const closedWhenShown = [...closed]
        const items = yield* shown(client, id)
        yield* Fiber.join(interrupt)
        return { session, closedWhenShown, items }
      }),
    { closed, closeDelay: "500 millis" },
  )

  expect(outcome.closedWhenShown).toEqual([])
  expect(outcome.session.status).toBe("idle")
  expect(outcome.items).toEqual([])
})
