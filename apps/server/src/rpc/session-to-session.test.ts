import { ProjectRpcs } from "@ivin/contracts/project"
import { SessionRpcs } from "@ivin/contracts/session"
import { TranscriptRpcs } from "@ivin/contracts/transcript"
import type { ScriptedSend } from "@ivin/harness"
import { Effect, Fiber, Layer } from "effect"
import { expect, test } from "vitest"
import { projectHandlers } from "./handlers/project.ts"
import { sessionHandlers } from "./handlers/session.ts"
import { layerTabServices } from "./handlers/tab.ts"
import { transcriptHandlers } from "./handlers/transcript.ts"
import { layerPluginServices } from "./plugin-services.ts"
import { idle, itemsOf, running, untilSession } from "./test-scripts.ts"
import { type ClientOf, testServerFor } from "./test-server.ts"
import { until } from "./test-waits.ts"

const SessionToSessionRpcs = ProjectRpcs.merge(SessionRpcs, TranscriptRpcs)
type Client = ClientOf<typeof SessionToSessionRpcs>
const { withServer } = testServerFor(
  SessionToSessionRpcs,
  Layer.mergeAll(projectHandlers, sessionHandlers, transcriptHandlers),
  layerPluginServices.pipe(Layer.provideMerge(layerTabServices)),
)

// "work" keeps its turn running, so the agent can be asked; any other message runs and ends.
const turns = [[running], [running, idle]]
const turnFor = (text: string) => (text.endsWith("work") ? 0 : 1)

const working = (client: Client, text = "work", projectPath = "/p") =>
  Effect.gen(function* () {
    const session = yield* client["session.create"]({ projectPath })
    yield* client["session.sendMessage"]({
      sessionId: session.id,
      messageId: crypto.randomUUID(),
      text,
    })
    yield* untilSession(client, session.id, (s) => s.status === "working")
    return session
  })

const approvalsOf = (client: Client, sessionId: string, count: number) =>
  until(
    itemsOf(client, sessionId),
    (items) => items.filter((item) => item.type === "approval").length >= count,
  ).pipe(Effect.map((items) => items.filter((item) => item.type === "approval")))

const userMessagesOf = (client: Client, sessionId: string, count: number) =>
  until(
    itemsOf(client, sessionId),
    (items) =>
      items.filter((item) => item.type === "message" && item.role === "user").length >= count,
  ).pipe(
    Effect.map((items) =>
      items.flatMap((item) => (item.type === "message" && item.role === "user" ? [item] : [])),
    ),
  )

const answer = (client: Client, sessionId: string, requestId: string, choice: string) =>
  client["session.answerApproval"]({ sessionId, requestId, allow: choice !== "deny", choice })

test("an agent's message waits for the user's approval in its session, then reaches the other session as sent by it, and is not asked again", async () => {
  const sent: ScriptedSend[] = []
  const outcome = await withServer(
    (client) =>
      Effect.gen(function* () {
        const from = yield* working(client)
        const to = yield* client["session.create"]({ projectPath: "/p" })
        const sending = yield* client["session.sendToSession"]({
          sessionId: to.id,
          fromSessionId: from.id,
          text: "hello",
        }).pipe(Effect.forkChild)
        const [approval] = yield* approvalsOf(client, from.id, 1)
        yield* answer(client, from.id, approval!.requestId, "session")
        yield* Fiber.join(sending)
        yield* client["session.sendToSession"]({
          sessionId: to.id,
          fromSessionId: from.id,
          text: "hello again",
        })
        return {
          from,
          approval,
          received: yield* userMessagesOf(client, to.id, 2),
          approvals: (yield* itemsOf(client, from.id)).filter((item) => item.type === "approval"),
        }
      }),
    { turns, scripted: { sent, turnFor } },
  )

  expect(outcome.approval).toMatchObject({ asked: { plugin: "ivin", detail: "hello" } })
  expect(outcome.approvals).toHaveLength(1)
  const sender = { _tag: "session", sessionId: outcome.from.id, title: "work" }
  expect(outcome.received.map(({ text, sender }) => ({ text, sender }))).toEqual([
    { text: "hello", sender },
    { text: "hello again", sender },
  ])
  const read = sent.find((s) => s.text.endsWith("]\n\nhello"))?.text
  expect(read).toContain(`[Message from the ivin session "work" (id ${outcome.from.id}).`)
  expect(read).toMatch(/has not answered a question you asked them, ask it again/)
})

test("a denied message is not sent, and Always allow stops asking toward every session", async () => {
  const outcome = await withServer(
    (client) =>
      Effect.gen(function* () {
        const from = yield* working(client)
        const first = yield* client["session.create"]({ projectPath: "/p" })
        const second = yield* client["session.create"]({ projectPath: "/p" })
        const denied = yield* client["session.sendToSession"]({
          sessionId: first.id,
          fromSessionId: from.id,
          text: "no",
        }).pipe(Effect.flip, Effect.forkChild)
        const [asked] = yield* approvalsOf(client, from.id, 1)
        yield* answer(client, from.id, asked!.requestId, "deny")
        const error = yield* Fiber.join(denied)
        const always = yield* client["session.sendToSession"]({
          sessionId: first.id,
          fromSessionId: from.id,
          text: "yes",
        }).pipe(Effect.forkChild)
        const [, again] = yield* approvalsOf(client, from.id, 2)
        yield* answer(client, from.id, again!.requestId, "always")
        yield* Fiber.join(always)
        yield* client["session.sendToSession"]({
          sessionId: second.id,
          fromSessionId: from.id,
          text: "unasked",
        })
        return {
          error,
          first: yield* userMessagesOf(client, first.id, 1),
          second: yield* userMessagesOf(client, second.id, 1),
          approvals: (yield* itemsOf(client, from.id)).filter((item) => item.type === "approval"),
        }
      }),
    { turns, scripted: { turnFor } },
  )

  expect(outcome.error._tag).toBe("SessionMessageDenied")
  expect(outcome.first.map(({ text }) => text)).toEqual(["yes"])
  expect(outcome.second.map(({ text }) => text)).toEqual(["unasked"])
  expect(outcome.approvals).toHaveLength(2)
})

test("an agent reaches neither its own session, nor another project's, nor an archived one", async () => {
  const outcome = await withServer(
    (client) =>
      Effect.gen(function* () {
        const from = yield* client["session.create"]({ projectPath: "/p" })
        const peer = yield* client["session.create"]({ projectPath: "/p" })
        const archived = yield* client["session.create"]({ projectPath: "/p" })
        yield* client["session.archive"]({ sessionId: archived.id })
        const elsewhere = yield* client["session.create"]({ projectPath: "/q" })
        const reasonOf = (sessionId: string) =>
          client["session.sendToSession"]({ sessionId, fromSessionId: from.id, text: "x" }).pipe(
            Effect.flip,
            Effect.map((error) => (error._tag === "SessionOutOfReach" ? error.reason : error._tag)),
          )
        return {
          listed: (yield* client["session.listOthers"]({ sessionId: from.id })).map((s) => s.id),
          peer: peer.id,
          reasons: [
            yield* reasonOf(from.id),
            yield* reasonOf(elsewhere.id),
            yield* reasonOf(archived.id),
          ],
          read: yield* client["session.readMessages"]({
            sessionId: elsewhere.id,
            fromSessionId: from.id,
            limit: 5,
          }).pipe(Effect.flip),
        }
      }),
    { turns, scripted: { turnFor } },
  )

  expect(outcome.listed).toEqual([outcome.peer])
  expect(outcome.reasons).toEqual(["itself", "otherProject", "archived"])
  expect(outcome.read).toMatchObject({ _tag: "SessionOutOfReach", reason: "otherProject" })
})

test("past the chain depth the settings set, a message between agents asks even when they are allowed", async () => {
  const outcome = await withServer(
    (client) =>
      Effect.gen(function* () {
        const first = yield* working(client)
        const second = yield* working(client, "more work")
        // Depth 1: from a turn the user opened.
        yield* client["session.sendToSession"]({
          sessionId: second.id,
          fromSessionId: first.id,
          text: "start work",
        })
        yield* client["session.sendNow"]({ sessionId: second.id })
        yield* until(itemsOf(client, second.id), (items) =>
          items.some((item) => item.type === "message" && item.sender !== undefined),
        )
        yield* untilSession(client, second.id, (s) => s.status === "working")
        // Depth 2: from the turn the first agent's message opened.
        const reply = yield* client["session.sendToSession"]({
          sessionId: first.id,
          fromSessionId: second.id,
          text: "reply",
        }).pipe(Effect.forkChild)
        const [asked] = yield* approvalsOf(client, second.id, 1)
        yield* answer(client, second.id, asked!.requestId, "session")
        yield* Fiber.join(reply)
        return { asked, firstApprovals: yield* approvalsOf(client, first.id, 0) }
      }),
    {
      turns,
      scripted: { turnFor },
      settings: ['{ "agents": { "sessionMessages": "allow", "sessionMessageDepth": 1 } }'],
    },
  )

  expect(outcome.asked).toMatchObject({ asked: { plugin: "ivin" } })
  expect(outcome.firstApprovals).toHaveLength(0)
})

test("read_session gives the last messages, and a message from the user's shell asks nothing and has no sender", async () => {
  const outcome = await withServer(
    (client) =>
      Effect.gen(function* () {
        const reader = yield* client["session.create"]({ projectPath: "/p" })
        const target = yield* client["session.create"]({ projectPath: "/p" })
        yield* client["session.sendToSession"]({ sessionId: target.id, text: "one" })
        yield* untilSession(client, target.id, (s) => s.status === "idle")
        yield* client["session.sendToSession"]({ sessionId: target.id, text: "two" })
        yield* userMessagesOf(client, target.id, 2)
        return yield* client["session.readMessages"]({
          sessionId: target.id,
          fromSessionId: reader.id,
          limit: 1,
        })
      }),
    { turns, scripted: { turnFor, cycle: true } },
  )

  expect(outcome).toHaveLength(1)
  expect(outcome[0]).toMatchObject({ role: "user", text: "two" })
  expect(outcome[0]).not.toHaveProperty("sender")
})

test("from a session whose agent is not at work, the user sent it from the session's terminal: nothing asks, and it keeps that session as its sender", async () => {
  const outcome = await withServer(
    (client) =>
      Effect.gen(function* () {
        const from = yield* client["session.create"]({ projectPath: "/p" })
        yield* client["session.sendMessage"]({
          sessionId: from.id,
          messageId: crypto.randomUUID(),
          text: "done",
        })
        yield* untilSession(client, from.id, (s) => s.status === "idle")
        const to = yield* client["session.create"]({ projectPath: "/p" })
        yield* client["session.sendToSession"]({
          sessionId: to.id,
          fromSessionId: from.id,
          text: "from the terminal",
        })
        return {
          from,
          received: yield* userMessagesOf(client, to.id, 1),
          approvals: (yield* itemsOf(client, from.id)).filter((item) => item.type === "approval"),
        }
      }),
    { turns, scripted: { turnFor, cycle: true } },
  )

  expect(outcome.approvals).toHaveLength(0)
  expect(outcome.received[0]?.sender).toEqual({
    _tag: "session",
    sessionId: outcome.from.id,
    title: "done",
  })
})
