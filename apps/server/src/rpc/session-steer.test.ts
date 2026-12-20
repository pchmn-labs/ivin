import { SessionRpcs } from "@ivin/contracts/session"
import { type HarnessOutput, TranscriptRpcs } from "@ivin/contracts/transcript"
import {
  scriptedLater,
  scriptedRead,
  type ScriptedElement,
  type ScriptedOptions,
  type ScriptedSend,
} from "@ivin/harness"
import { Deferred, Effect, Layer } from "effect"
import type { DatabaseSync } from "node:sqlite"
import { expect, test } from "vitest"
import { layerSessionServices, sessionHandlers } from "./handlers/session.ts"
import { transcriptHandlers } from "./handlers/transcript.ts"
import {
  idle,
  running,
  said,
  askedApproval as asked,
  itemsOf as items,
  sessionOf,
  untilSession,
} from "./test-scripts.ts"
import { type ClientOf, newDatabase, testServerFor } from "./test-server.ts"
import { until } from "./test-waits.ts"

const SessionSteerRpcs = SessionRpcs.merge(TranscriptRpcs)
type Client = ClientOf<typeof SessionSteerRpcs>
const { withServer: withTestServer } = testServerFor(
  SessionSteerRpcs,
  Layer.mergeAll(sessionHandlers, transcriptHandlers),
  layerSessionServices,
)

const withServer = <A, E>(
  db: DatabaseSync,
  turns: readonly (readonly ScriptedElement[])[],
  use: (client: Client) => Effect.Effect<A, E>,
  options: ScriptedOptions = {},
) => withTestServer(use, { db, turns, scripted: { reportSession: true, ...options } })

const messages = (client: Client, sessionId: string) =>
  items(client, sessionId).pipe(
    Effect.map((all) =>
      all.flatMap((item) =>
        item.type === "message" && item.role === "user" ? [{ id: item.id, steer: item.steer }] : [],
      ),
    ),
  )

// Sends m1, which stops on an approval, then each of `steers` while the turn waits on it.
const startWithSteers = (client: Client, steers: readonly string[]) =>
  Effect.gen(function* () {
    const session = yield* client["session.create"]({ projectPath: "/p" })
    yield* client["session.sendMessage"]({ sessionId: session.id, messageId: "m1", text: "go" })
    yield* untilSession(client, session.id, (s) => s.status === "waiting")
    for (const id of steers) {
      yield* client["session.sendMessage"]({ sessionId: session.id, messageId: id, text: id })
    }
    return session.id
  })

test("messages sent while the agent works wait as pending, then join the turn as steers once read", async () => {
  const sent: ScriptedSend[] = []
  const outcome = await withServer(
    newDatabase(),
    [[running, asked, scriptedRead, said("Noted"), idle]],
    (client) =>
      Effect.gen(function* () {
        const id = yield* startWithSteers(client, ["m2", "m3"])
        const pending = yield* sessionOf(client, id)
        const before = yield* messages(client, id)
        yield* client["session.answerApproval"]({ sessionId: id, requestId: "r1", allow: true })
        const after = yield* untilSession(client, id, (s) => s.status === "idle")
        return { pending, before, after, messages: yield* messages(client, id) }
      }),
    { sent },
  )

  expect(sent.map((s) => s.id)).toEqual(["m1", "m2", "m3"])
  expect(outcome.pending.status).toBe("waiting")
  expect(outcome.pending.pendingMessages.map((m) => m.id)).toEqual(["m2", "m3"])
  expect(outcome.before).toEqual([{ id: "m1", steer: false }])
  expect(outcome.after.pendingMessages).toEqual([])
  expect(outcome.messages).toEqual([
    { id: "m1", steer: false },
    { id: "m2", steer: true },
    { id: "m3", steer: true },
  ])
})

test("a steer stored in the transcript is a steer again after a restart", async () => {
  const db = newDatabase()
  const id = await withServer(db, [[running, asked, scriptedRead, idle]], (client) =>
    Effect.gen(function* () {
      const id = yield* startWithSteers(client, ["m2"])
      yield* client["session.answerApproval"]({ sessionId: id, requestId: "r1", allow: true })
      yield* untilSession(client, id, (s) => s.status === "idle")
      return id
    }),
  )

  const reloaded = await withServer(db, [], (client) => messages(client, id))

  expect(reloaded).toEqual([
    { id: "m1", steer: false },
    { id: "m2", steer: true },
  ])
})

test("a message the turn ends before reading starts the next turn, not a steer", async () => {
  const result = await withServer(
    newDatabase(),
    [
      [running, asked, idle],
      [running, said("Next"), idle],
    ],
    (client) =>
      Effect.gen(function* () {
        const id = yield* startWithSteers(client, ["m2"])
        yield* client["session.answerApproval"]({ sessionId: id, requestId: "r1", allow: true })
        yield* until(items(client, id), (all) => all.at(-1)?.type === "message")
        return yield* messages(client, id)
      }),
  )

  expect(result).toEqual([
    { id: "m1", steer: false },
    { id: "m2", steer: false },
  ])
})

test("a message sent while /compact runs waits as pending, then starts the next turn", async () => {
  const gate = Effect.runSync(Deferred.make<void>())
  const compacted: HarnessOutput = {
    type: "compaction_ended",
    outcome: "completed",
    auto: false,
    beforeTokens: null,
    afterTokens: null,
    reason: null,
    raw: null,
  }
  const outcome = await withServer(
    newDatabase(),
    [
      [{ type: "compaction_started", raw: null }, scriptedLater(gate, [compacted, idle])],
      [running, said("Next"), idle],
    ],
    (client) =>
      Effect.gen(function* () {
        const session = yield* client["session.create"]({ projectPath: "/p" })
        const id = session.id
        yield* client["session.sendMessage"]({ sessionId: id, messageId: "m1", text: "/compact" })
        yield* until(items(client, id), (all) => all.some((i) => i.type === "compaction"))
        yield* client["session.sendMessage"]({ sessionId: id, messageId: "m2", text: "m2" })
        const pending = yield* sessionOf(client, id)
        const before = yield* messages(client, id)
        yield* Deferred.succeed(gate, undefined)
        yield* until(items(client, id), (all) => {
          const last = all.at(-1)
          return last?.type === "message" && last.role === "assistant"
        })
        const after = yield* untilSession(client, id, (s) => s.status === "idle")
        return { pending, before, after, messages: yield* messages(client, id) }
      }),
  )

  expect(outcome.pending.status).toBe("working")
  expect(outcome.pending.pendingMessages.map((m) => m.id)).toEqual(["m2"])
  expect(outcome.before).toEqual([{ id: "m1", steer: false }])
  expect(outcome.after.pendingMessages).toEqual([])
  expect(outcome.messages).toEqual([
    { id: "m1", steer: false },
    { id: "m2", steer: false },
  ])
})

test("a withdrawn message leaves the agent's queue and comes back as unread", async () => {
  const outcome = await withServer(
    newDatabase(),
    [[running, asked, scriptedRead, idle]],
    (client) =>
      Effect.gen(function* () {
        const id = yield* startWithSteers(client, ["m2", "m3"])
        const withdrawn = yield* client["session.withdrawMessage"]({
          sessionId: id,
          messageId: "m2",
        })
        yield* client["session.answerApproval"]({ sessionId: id, requestId: "r1", allow: true })
        yield* untilSession(client, id, (s) => s.status === "idle")
        return { withdrawn, messages: yield* messages(client, id) }
      }),
  )

  expect(outcome.withdrawn.pendingMessages.map((m) => m.id)).toEqual(["m3"])
  expect(outcome.withdrawn.unreadMessages).toEqual([{ id: "m2", text: "m2", images: [] }])
  expect(outcome.messages).toEqual([
    { id: "m1", steer: false },
    { id: "m3", steer: true },
  ])
})

test("withdrawing a message the agent already read changes nothing", async () => {
  const outcome = await withServer(
    newDatabase(),
    [[running, asked, scriptedRead, idle]],
    (client) =>
      Effect.gen(function* () {
        const id = yield* startWithSteers(client, ["m2"])
        yield* client["session.answerApproval"]({ sessionId: id, requestId: "r1", allow: true })
        yield* untilSession(client, id, (s) => s.status === "idle")
        return yield* client["session.withdrawMessage"]({ sessionId: id, messageId: "m2" })
      }),
  )

  expect(outcome.pendingMessages).toEqual([])
  expect(outcome.unreadMessages).toEqual([])
})

test("the next message clears the unread messages", async () => {
  const unread = await withServer(
    newDatabase(),
    [
      [running, asked],
      [running, said("ok"), idle],
    ],
    (client) =>
      Effect.gen(function* () {
        const id = yield* startWithSteers(client, ["m2"])
        yield* client["session.interrupt"]({ sessionId: id })
        yield* untilSession(client, id, (s) => s.unreadMessages.length === 1)
        const after = yield* client["session.sendMessage"]({
          sessionId: id,
          messageId: "m3",
          text: "m2",
        })
        return after.unreadMessages
      }),
  )

  expect(unread).toEqual([])
})

test("sending now stops the turn, and the pending messages start the next one", async () => {
  const interrupted: string[] = []
  const outcome = await withServer(
    newDatabase(),
    [
      [running, asked],
      [running, said("Next"), idle],
    ],
    (client) =>
      Effect.gen(function* () {
        const id = yield* startWithSteers(client, ["m2"])
        yield* client["session.sendNow"]({ sessionId: id })
        const all = yield* until(items(client, id), (all) => {
          const last = all.at(-1)
          return last?.type === "message" && last.role === "assistant"
        })
        const session = yield* untilSession(client, id, (s) => s.status === "idle")
        return { id, all, session }
      }),
    { interrupted },
  )

  expect(interrupted).toEqual([outcome.id])
  expect(outcome.session.pendingMessages).toEqual([])
  expect(outcome.session.unreadMessages).toEqual([])
  expect(
    outcome.all.map((i) => (i.type === "message" ? `${i.role}:${i.text}:${i.steer}` : i.type)),
  ).toEqual(["user:go:false", "approval", "interruption", "user:m2:false", "assistant:Next:false"])
})

test("pending messages left by a previous server are unread after a restart", async () => {
  const db = newDatabase()
  const id = await withServer(db, [[running, asked]], (client) => startWithSteers(client, ["m2"]))

  const session = await withServer(db, [], (client) => sessionOf(client, id))

  expect(session.pendingMessages).toEqual([])
  expect(session.unreadMessages.map((m) => m.id)).toEqual(["m2"])
})
