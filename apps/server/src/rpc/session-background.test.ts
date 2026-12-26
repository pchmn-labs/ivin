import { ProjectRpcs } from "@ivin/contracts/project"
import { SessionRpcs } from "@ivin/contracts/session"
import { TabRpcs } from "@ivin/contracts/tab"
import { type HarnessOutput, TranscriptRpcs } from "@ivin/contracts/transcript"
import { scriptedLater, type ScriptedElement, type ScriptedOptions } from "@ivin/harness"
import { Deferred, Effect, Layer } from "effect"
import type { DatabaseSync } from "node:sqlite"
import { expect, test } from "vitest"
import { layerSessionRunsWith } from "../modules/session/usecases/session-runs.ts"
import { projectHandlers } from "./handlers/project.ts"
import { sessionHandlers } from "./handlers/session.ts"
import {
  layerTabServices,
  layerTabServicesWith as layerServicesWith,
  tabHandlers,
} from "./handlers/tab.ts"
import { transcriptHandlers } from "./handlers/transcript.ts"
import { idle, running, said, untilSession, interruptShown } from "./test-scripts.ts"
import { type ClientOf, newDatabase, testServerFor } from "./test-server.ts"
import { until } from "./test-waits.ts"

const SessionBackgroundRpcs = ProjectRpcs.merge(SessionRpcs, TabRpcs, TranscriptRpcs)
type Client = ClientOf<typeof SessionBackgroundRpcs>
const { withServer: withTestServer } = testServerFor(
  SessionBackgroundRpcs,
  Layer.mergeAll(projectHandlers, sessionHandlers, tabHandlers, transcriptHandlers),
  layerTabServices,
)

const started = (taskId = "k1", kind: "agent" | "command" = "command"): HarnessOutput => ({
  type: "task_started",
  taskId,
  toolCallId: `call-${taskId}`,
  kind,
  description: `Task ${taskId}`,
  raw: null,
})
const ended = (taskId = "k1"): HarnessOutput => ({
  type: "task_ended",
  taskId,
  outcome: "completed",
  summary: "done",
  output: null,
  raw: null,
})
const outputFile = (taskId = "k1"): HarnessOutput => ({
  type: "task_output_file",
  taskId,
  path: `/tasks/${taskId}.output`,
})
// The turn that starts a task and ends while it still runs.
const turn: ScriptedElement[] = [running, started(), said("started it"), idle]

const withServer = <A, E>(
  db: DatabaseSync,
  turns: readonly (readonly ScriptedElement[])[],
  options: ScriptedOptions,
  use: (client: Client) => Effect.Effect<A, E>,
) =>
  withTestServer(use, {
    db,
    turns,
    scripted: options,
    services: layerServicesWith(layerSessionRunsWith("20 millis")),
  })

const gate = () => Effect.runSync(Deferred.make<void>())

const send = (client: Client, sessionId: string, messageId = "m1") =>
  client["session.sendMessage"]({ sessionId, messageId, text: "go" })

const itemsOf = (db: DatabaseSync, sessionId: string, type: string) =>
  (
    db
      .prepare(
        "SELECT payload FROM transcript_items WHERE session_id = ? AND type = ? ORDER BY position",
      )
      .all(sessionId, type) as { payload: string }[]
  ).map((row) => JSON.parse(row.payload) as Record<string, unknown>)

test("a turn that ends while a task runs leaves the session in background, listing the task and its item", async () => {
  const db = newDatabase()
  const session = await withServer(db, [turn], {}, (client) =>
    Effect.gen(function* () {
      const created = yield* client["session.create"]({ projectPath: "/p" })
      yield* send(client, created.id)
      return yield* untilSession(client, created.id, (s) => s.status === "in_background")
    }),
  )
  const [item] = itemsOf(db, session.id, "task")
  expect(session.backgroundTasks).toEqual([
    {
      taskId: "k1",
      kind: "command",
      description: "Task k1",
      itemId: item!["id"],
      toolCallId: item!["toolCallId"],
      at: item!["at"],
    },
  ])
})

test("a background task's approval makes the session waiting, and its ended turn stays ended", async () => {
  const ends = gate()
  const later = gate()
  const asks: HarnessOutput = {
    type: "approval_request",
    requestId: "r1",
    toolCallId: null,
    name: "Bash",
    input: "ls",
    raw: null,
  }
  const seen = await withServer(
    newDatabase(),
    [[running, started(), scriptedLater(ends, [idle]), scriptedLater(later, [asks])]],
    {},
    (client) =>
      Effect.gen(function* () {
        const { id } = yield* client["session.create"]({ projectPath: "/p" })
        yield* send(client, id)
        const inTurn = yield* untilSession(client, id, (s) => s.turnRunning)
        yield* Deferred.succeed(ends, undefined)
        const background = yield* untilSession(client, id, (s) => s.status === "in_background")
        yield* Deferred.succeed(later, undefined)
        const waiting = yield* untilSession(client, id, (s) => s.status === "waiting")
        return [inTurn, background, waiting].map((s) => [s.turn, s.turnRunning])
      }),
  )
  expect(seen).toEqual([
    [1, true],
    [1, false],
    [1, false],
  ])
})

test("the turn the agent starts after a task ends makes the session working again, then idle", async () => {
  const db = newDatabase()
  const first = gate()
  const second = gate()
  const result = await withServer(
    db,
    [
      [
        ...turn,
        scriptedLater(first, [ended(), running, said("it finished")]),
        scriptedLater(second, [idle]),
      ],
    ],
    {},
    (client) =>
      Effect.gen(function* () {
        const created = yield* client["session.create"]({ projectPath: "/p" })
        yield* send(client, created.id)
        yield* untilSession(client, created.id, (s) => s.status === "in_background")
        yield* Deferred.succeed(first, undefined)
        const working = yield* untilSession(client, created.id, (s) => s.status === "working")
        yield* Deferred.succeed(second, undefined)
        const after = yield* untilSession(client, created.id, (s) => s.status === "idle")
        return { working: working.backgroundTasks, after: after.backgroundTasks }
      }),
  )
  expect(result).toEqual({ working: [], after: [] })
})

test("a session stays in background until its last task ends", async () => {
  const db = newDatabase()
  const first = gate()
  const second = gate()
  const result = await withServer(
    db,
    [
      [
        running,
        started("k1"),
        started("k2", "agent"),
        idle,
        scriptedLater(first, [ended("k1")]),
        scriptedLater(second, [ended("k2")]),
      ],
    ],
    {},
    (client) =>
      Effect.gen(function* () {
        const created = yield* client["session.create"]({ projectPath: "/p" })
        yield* send(client, created.id)
        const both = yield* untilSession(client, created.id, (s) => s.backgroundTasks.length === 2)
        yield* Deferred.succeed(first, undefined)
        const one = yield* untilSession(client, created.id, (s) => s.backgroundTasks.length === 1)
        yield* Deferred.succeed(second, undefined)
        const none = yield* untilSession(client, created.id, (s) => s.status === "idle")
        return [
          both.status,
          one.status,
          one.backgroundTasks[0]?.taskId,
          none.status,
          none.backgroundTasks,
        ]
      }),
  )
  expect(result).toEqual(["in_background", "in_background", "k2", "idle", []])
})

test("a task that starts during a turn leaves the session working until the turn ends", async () => {
  const db = newDatabase()
  const result = await withServer(db, [[running, started(), said("working")]], {}, (client) =>
    Effect.gen(function* () {
      const created = yield* client["session.create"]({ projectPath: "/p" })
      yield* send(client, created.id)
      return yield* untilSession(client, created.id, (s) => s.backgroundTasks.length === 1)
    }),
  )
  expect(result.status).toBe("working")
})

test("a task is an item, ended by its notification with the output its command ended with", async () => {
  const db = newDatabase()
  const done = gate()
  const tasks = await withServer(
    db,
    [[running, started(), outputFile(), idle, scriptedLater(done, [ended()])]],
    { taskOutputs: { "/tasks/k1.output": "built\nfinished\n" } },
    (client) =>
      Effect.gen(function* () {
        const created = yield* client["session.create"]({ projectPath: "/p" })
        yield* send(client, created.id)
        yield* untilSession(client, created.id, (s) => s.status === "in_background")
        const running = yield* client["session.taskOutput"]({ sessionId: created.id, taskId: "k1" })
        yield* Deferred.succeed(done, undefined)
        yield* untilSession(client, created.id, (s) => s.status === "idle")
        const after = yield* client["session.taskOutput"]({ sessionId: created.id, taskId: "k1" })
        return { running, after, items: itemsOf(db, created.id, "task") }
      }),
  )
  expect(tasks.running).toBe("built\nfinished\n")
  expect(tasks.after).toBeNull()
  expect(tasks.items).toMatchObject([
    { taskId: "k1", status: "completed", summary: "done", output: "built\nfinished\n" },
  ])
})

test("stopping a task asks the agent to stop that task and keeps the session in background", async () => {
  const stoppedTasks: string[] = []
  const db = newDatabase()
  const stopped = await withServer(db, [turn], { stoppedTasks }, (client) =>
    Effect.gen(function* () {
      const created = yield* client["session.create"]({ projectPath: "/p" })
      yield* send(client, created.id)
      yield* untilSession(client, created.id, (s) => s.status === "in_background")
      yield* client["session.stopTask"]({ sessionId: created.id, taskId: "k1" })
      const after = yield* untilSession(client, created.id, () => true)
      return { id: created.id, status: after.status }
    }),
  )
  expect(stoppedTasks).toEqual([`${stopped.id}/k1`])
  expect(stopped.status).toBe("in_background")
  expect(itemsOf(db, stopped.id, "task_stop")).toMatchObject([
    { taskId: "k1", description: "Task k1" },
  ])
})

test("stopping a task the session does not list asks nothing and writes no line", async () => {
  const stoppedTasks: string[] = []
  const db = newDatabase()
  const id = await withServer(db, [turn], { stoppedTasks }, (client) =>
    Effect.gen(function* () {
      const created = yield* client["session.create"]({ projectPath: "/p" })
      yield* send(client, created.id)
      yield* untilSession(client, created.id, (s) => s.status === "in_background")
      yield* client["session.stopTask"]({ sessionId: created.id, taskId: "unknown" })
      return created.id
    }),
  )
  expect(stoppedTasks).toEqual([])
  expect(itemsOf(db, id, "task_stop")).toEqual([])
})

test("a subagent's steps are stored under its call, whether the call started a task or the turn waits for it", async () => {
  const db = newDatabase()
  const step = (parent: string): HarnessOutput => ({
    type: "tool_call",
    toolCallId: `${parent}-ls`,
    name: "Bash",
    input: { command: "ls" },
    parentToolCallId: parent,
    raw: null,
  })
  await withServer(
    db,
    [[running, started("k1", "agent"), step("call-k1"), step("foreground"), idle]],
    {},
    (client) =>
      Effect.gen(function* () {
        const created = yield* client["session.create"]({ projectPath: "/p" })
        yield* send(client, created.id)
        yield* untilSession(client, created.id, (s) => s.status === "in_background")
        expect(itemsOf(db, created.id, "tool_call")).toMatchObject([
          { toolCallId: "call-k1-ls", parentToolCallId: "call-k1" },
          { toolCallId: "foreground-ls", parentToolCallId: "foreground" },
        ])
        for (const [call, step] of [
          ["call-k1", "call-k1-ls"],
          ["foreground", "foreground-ls"],
        ] as const) {
          const steps = yield* client["transcript.getTaskItems"]({
            sessionId: created.id,
            toolCallId: call,
          })
          expect(steps).toMatchObject([{ type: "tool_call", toolCallId: step }])
        }
      }),
  )
})

test("archiving a session in background stops its agent and ends its tasks", async () => {
  const db = newDatabase()
  const closed: string[] = []
  const result = await withServer(db, [turn], { closed }, (client) =>
    Effect.gen(function* () {
      const created = yield* client["session.create"]({ projectPath: "/p" })
      yield* send(client, created.id)
      yield* untilSession(client, created.id, (s) => s.status === "in_background")
      yield* client["session.archive"]({ sessionId: created.id })
      const [archived] = yield* until(
        client["session.listArchived"]({ projectPath: "/p" }),
        (sessions) => sessions.length > 0,
      )
      return { archived: archived!, closed: [...closed], tasks: itemsOf(db, created.id, "task") }
    }),
  )
  expect(result.closed).toHaveLength(1)
  expect(result.archived).toMatchObject({ status: "idle", backgroundTasks: [] })
  expect(result.tasks).toMatchObject([{ status: "stopped" }])
})

test.each([
  {
    trigger: "interrupting",
    stop: (client: Client, id: string) => interruptShown(client, id),
  },
  {
    trigger: "closing the tab of",
    stop: (client: Client, id: string) => client["tab.close"]({ sessionId: id }),
  },
])("$trigger a session in background stops its agent and ends its tasks", async ({ stop }) => {
  const db = newDatabase()
  const closed: string[] = []
  const session = await withServer(db, [turn], { closed }, (client) =>
    Effect.gen(function* () {
      yield* client["project.open"]({ path: "/p" })
      const created = yield* client["session.create"]({ projectPath: "/p" })
      yield* client["tab.open"]({ sessionId: created.id })
      yield* send(client, created.id)
      yield* untilSession(client, created.id, (s) => s.status === "in_background")
      yield* stop(client, created.id)
      return yield* untilSession(client, created.id, (s) => s.status === "idle")
    }),
  )
  expect(closed).toHaveLength(1)
  expect(session.backgroundTasks).toEqual([])
})
