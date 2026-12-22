import { ProjectRpcs } from "@ivin/contracts/project"
import type { HarnessProgram } from "@ivin/contracts/server"
import { SessionRpcs } from "@ivin/contracts/session"
import { TranscriptRpcs } from "@ivin/contracts/transcript"
import { HarnessProvider, layerScripted } from "@ivin/harness"
import { Deferred, Effect, Fiber, Layer } from "effect"
import { expect, test } from "vitest"
import { PluginServices } from "../modules/plugin/usecases/plugin-services.ts"
import { projectHandlers } from "./handlers/project.ts"
import { sessionHandlers } from "./handlers/session.ts"
import { layerTabServices } from "./handlers/tab.ts"
import { transcriptHandlers } from "./handlers/transcript.ts"
import { layerPluginServices } from "./plugin-services.ts"
import { idle, itemsOf, running, sessionOf, untilSession } from "./test-scripts.ts"
import { type ClientOf, newDatabase, testServerFor } from "./test-server.ts"
import { until } from "./test-waits.ts"

const SessionSendOrderRpcs = ProjectRpcs.merge(SessionRpcs, TranscriptRpcs)
type Client = ClientOf<typeof SessionSendOrderRpcs>
const { withServer } = testServerFor(
  SessionSendOrderRpcs,
  Layer.mergeAll(projectHandlers, sessionHandlers, transcriptHandlers),
  layerPluginServices.pipe(Layer.provideMerge(layerTabServices)),
)

const installed: HarnessProgram = { name: "agent", path: "/bin/agent", install: "install agent" }
const missing: HarnessProgram = { ...installed, path: null }

// Each send looks its harness's program up once, before any other step, as `session.create` does.
const harnessWith = (lookups: Array<Effect.Effect<HarnessProgram>>) =>
  Layer.effect(HarnessProvider)(
    Effect.gen(function* () {
      const provider = yield* HarnessProvider
      return {
        ...provider,
        program: Effect.suspend(() => lookups.shift() ?? Effect.succeed(installed)),
      }
    }),
  ).pipe(Layer.provide(layerScripted([[running, idle]], { cycle: true, program: installed })))

const newGate = () => ({
  reached: Effect.runSync(Deferred.make<void>()),
  release: Effect.runSync(Deferred.make<void>()),
})

const held = (gate: ReturnType<typeof newGate>, program: HarnessProgram) =>
  Deferred.succeed(gate.reached, undefined).pipe(
    Effect.andThen(Deferred.await(gate.release)),
    Effect.as(program),
  )

const userTexts = (client: Client, sessionId: string) =>
  itemsOf(client, sessionId).pipe(
    Effect.map((items) =>
      items.flatMap((item) => (item.type === "message" && item.role === "user" ? [item.text] : [])),
    ),
  )

const send = (client: Client, sessionId: string, text: string) =>
  client["session.sendMessage"]({ sessionId, messageId: crypto.randomUUID(), text })

const createWithFirstMessage = (client: Client, text: string) =>
  Effect.gen(function* () {
    yield* client["project.open"]({ path: "/p" })
    const services = yield* PluginServices
    const session = (yield* services.createSession({
      projectPath: "/p",
      text,
      workingFolder: undefined,
      sender: { _tag: "plugin", pluginId: "test" },
    })) as { readonly id: string }
    return session.id
  })

test("a message sent while the first one is still on its way waits behind it", async () => {
  const gate = newGate()
  const texts = await withServer(
    (client) =>
      Effect.gen(function* () {
        const session = yield* client["session.create"]({ projectPath: "/p" })
        const first = yield* send(client, session.id, "first").pipe(Effect.forkChild)
        yield* Deferred.await(gate.reached)
        const second = yield* send(client, session.id, "second").pipe(Effect.forkChild)
        yield* Effect.sleep("50 millis")
        yield* Deferred.succeed(gate.release, undefined)
        yield* Fiber.join(first)
        yield* Fiber.join(second)
        return yield* until(userTexts(client, session.id), (texts) => texts.length === 2)
      }),
    { harnesses: [harnessWith([Effect.succeed(installed), held(gate, installed)])] },
  )

  expect(texts).toEqual(["first", "second"])
})

test("a session created with a first message sends it before a message sent right after the creation", async () => {
  const gate = newGate()
  const texts = await withServer(
    (client) =>
      Effect.gen(function* () {
        const sessionId = yield* createWithFirstMessage(client, "first")
        const second = yield* send(client, sessionId, "second").pipe(Effect.forkChild)
        yield* Deferred.await(gate.reached)
        yield* Effect.sleep("50 millis")
        yield* Deferred.succeed(gate.release, undefined)
        yield* Fiber.join(second)
        return yield* until(userTexts(client, sessionId), (texts) => texts.length === 2)
      }),
    { harnesses: [harnessWith([Effect.succeed(installed), held(gate, installed)])] },
  )

  expect(texts).toEqual(["first", "second"])
})

test("a first message that is not sent is kept on the session, which is failed", async () => {
  const session = await withServer(
    (client) =>
      Effect.gen(function* () {
        const sessionId = yield* createWithFirstMessage(client, "first")
        return yield* untilSession(client, sessionId, (session) => session.status === "failed")
      }),
    { harnesses: [harnessWith([Effect.succeed(installed), Effect.succeed(missing)])] },
  )

  expect(session.firstMessageFailure).toEqual({
    message: "first",
    error: {
      _tag: "HarnessNotInstalled",
      sessionId: session.id,
      harness: "scripted",
      program: "agent",
    },
  })
})

test("a message waiting behind a first message that is not sent becomes the first message, and clears the failure", async () => {
  const gate = newGate()
  const outcome = await withServer(
    (client) =>
      Effect.gen(function* () {
        const sessionId = yield* createWithFirstMessage(client, "first")
        const second = yield* send(client, sessionId, "second").pipe(Effect.forkChild)
        yield* Deferred.await(gate.reached)
        yield* Effect.sleep("50 millis")
        yield* Deferred.succeed(gate.release, undefined)
        yield* Fiber.join(second)
        const texts = yield* until(userTexts(client, sessionId), (texts) => texts.length === 1)
        return { texts, session: yield* sessionOf(client, sessionId) }
      }),
    { harnesses: [harnessWith([Effect.succeed(installed), held(gate, missing)])] },
  )

  expect(outcome.texts).toEqual(["second"])
  expect(outcome.session.firstMessageFailure).toBeNull()
  expect(outcome.session.status).not.toBe("failed")
})

test("a later send refused on its way, before or when the agent would get it, keeps the first message that was not sent", async () => {
  const db = newDatabase()
  const outcome = await withServer(
    (client) =>
      Effect.gen(function* () {
        const sessionId = yield* createWithFirstMessage(client, "first")
        yield* untilSession(client, sessionId, (session) => session.status === "failed")
        const noWorktree = yield* client["session.sendMessage"]({
          sessionId,
          messageId: crypto.randomUUID(),
          text: "second",
          workingFolder: { kind: "existing_worktree", path: "/not-a-worktree" },
        }).pipe(Effect.flip)
        db.prepare("DELETE FROM trusted_projects").run()
        const notTrusted = yield* send(client, sessionId, "third").pipe(Effect.flip)
        return {
          refusals: [noWorktree._tag, notTrusted._tag],
          session: yield* sessionOf(client, sessionId),
        }
      }),
    { db, harnesses: [harnessWith([Effect.succeed(installed), Effect.succeed(missing)])] },
  )

  expect(outcome.refusals).toEqual(["WorktreeNotCreated", "ProjectNotTrusted"])
  expect(outcome.session.firstMessageFailure).toMatchObject({ message: "first" })
})
