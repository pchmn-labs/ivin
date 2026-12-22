import { ProjectRpcs } from "@ivin/contracts/project"
import { SessionRpcs } from "@ivin/contracts/session"
import { TabRpcs } from "@ivin/contracts/tab"
import type { ScriptedElement } from "@ivin/harness"
import { Effect, Layer } from "effect"
import { expect, test } from "vitest"
import { projectHandlers } from "./handlers/project.ts"
import { sessionHandlers } from "./handlers/session.ts"
import { layerTabServices, tabHandlers } from "./handlers/tab.ts"
import { calledTool, idle, running, said, send, sessionOf, untilSession } from "./test-scripts.ts"
import { newDatabase, testServerFor } from "./test-server.ts"

const { withServer } = testServerFor(
  ProjectRpcs.merge(SessionRpcs, TabRpcs),
  Layer.mergeAll(projectHandlers, sessionHandlers, tabHandlers),
  layerTabServices,
)

const turn: ScriptedElement[] = [running, said("done"), idle]
const working: ScriptedElement[] = [running, said("working"), calledTool]

test("a session whose turn ends is unseen until marked seen, and stays so across a restart", async () => {
  const db = newDatabase()
  const created = await withServer(
    (client) =>
      Effect.gen(function* () {
        const session = yield* client["session.create"]({ projectPath: "/p" })
        yield* send(client, session.id, "m1")
        yield* untilSession(client, session.id, (s) => s.status === "idle" && s.unseen)
        return session
      }),
    { db, turns: [turn], scripted: { reportSession: true } },
  )
  expect(created.unseen).toBe(false)

  const seen = await withServer(
    (client) =>
      Effect.gen(function* () {
        const afterRestart = yield* sessionOf(client, created.id)
        yield* client["session.markSeen"]({
          sessionId: created.id,
          statusChangedAt: afterRestart.statusChangedAt,
        })
        return {
          afterRestart: afterRestart.unseen,
          marked: (yield* sessionOf(client, created.id)).unseen,
        }
      }),
    { db },
  )
  expect(seen).toEqual({ afterRestart: true, marked: false })
})

test("a session that starts a new turn is no longer unseen", async () => {
  const unseen = await withServer(
    (client) =>
      Effect.gen(function* () {
        const session = yield* client["session.create"]({ projectPath: "/p" })
        yield* send(client, session.id, "m1")
        yield* untilSession(client, session.id, (s) => s.status === "idle" && s.unseen)
        yield* send(client, session.id, "m2")
        return (yield* untilSession(client, session.id, (s) => s.status === "working")).unseen
      }),
    { turns: [turn, working], scripted: { reportSession: true } },
  )
  expect(unseen).toBe(false)
})

test("a session left working when the server stops is not unseen after the restart", async () => {
  const db = newDatabase()
  const id = await withServer(
    (client) =>
      Effect.gen(function* () {
        const session = yield* client["session.create"]({ projectPath: "/p" })
        yield* send(client, session.id, "m1")
        yield* untilSession(client, session.id, (s) => s.status === "working")
        return session.id
      }),
    { db, turns: [working], scripted: { reportSession: true } },
  )

  const after = await withServer((client) => sessionOf(client, id), { db })
  expect({ status: after.status, unseen: after.unseen }).toEqual({ status: "idle", unseen: false })
})

test("marking seen a turn that is no longer the last leaves the later turn unseen", async () => {
  const unseen = await withServer(
    (client) =>
      Effect.gen(function* () {
        const session = yield* client["session.create"]({ projectPath: "/p" })
        yield* send(client, session.id, "m1")
        const first = yield* untilSession(
          client,
          session.id,
          (s) => s.status === "idle" && s.unseen,
        )
        // A later millisecond, so the second turn's end differs from the first's.
        yield* Effect.sleep("5 millis")
        yield* send(client, session.id, "m2")
        yield* untilSession(
          client,
          session.id,
          (s) =>
            s.status === "idle" &&
            s.statusChangedAt.epochMilliseconds > first.statusChangedAt.epochMilliseconds,
        )
        yield* client["session.markSeen"]({
          sessionId: session.id,
          statusChangedAt: first.statusChangedAt,
        })
        return (yield* sessionOf(client, session.id)).unseen
      }),
    { turns: [turn, turn], scripted: { reportSession: true } },
  )
  expect(unseen).toBe(true)
})

test("closing the tab of an unseen session marks it seen", async () => {
  const unseen = await withServer(
    (client) =>
      Effect.gen(function* () {
        yield* client["project.open"]({ path: "/p" })
        const session = yield* client["session.create"]({ projectPath: "/p" })
        yield* client["tab.open"]({ sessionId: session.id })
        yield* send(client, session.id, "m1")
        yield* untilSession(client, session.id, (s) => s.status === "idle" && s.unseen)
        yield* client["tab.close"]({ sessionId: session.id })
        return (yield* sessionOf(client, session.id)).unseen
      }),
    { turns: [turn], scripted: { reportSession: true } },
  )
  expect(unseen).toBe(false)
})

test("closing the tab of a working session stops it without marking it unseen", async () => {
  const after = await withServer(
    (client) =>
      Effect.gen(function* () {
        yield* client["project.open"]({ path: "/p" })
        const session = yield* client["session.create"]({ projectPath: "/p" })
        yield* client["tab.open"]({ sessionId: session.id })
        yield* send(client, session.id, "m1")
        yield* untilSession(client, session.id, (s) => s.status === "working")
        yield* client["tab.close"]({ sessionId: session.id })
        return yield* sessionOf(client, session.id)
      }),
    { turns: [working], scripted: { reportSession: true } },
  )
  expect({ status: after.status, unseen: after.unseen }).toEqual({ status: "idle", unseen: false })
})
