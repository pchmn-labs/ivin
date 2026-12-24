import { noRunDefaults } from "@ivin/contracts/harness"
import { ProjectRpcs } from "@ivin/contracts/project"
import { SessionRpcs } from "@ivin/contracts/session"
import { SettingRpcs } from "@ivin/contracts/setting"
import { type HarnessOutput, type TranscriptItem, TranscriptRpcs } from "@ivin/contracts/transcript"
import { layerScripted, type StartInput } from "@ivin/harness"
import { Deferred, Effect, Fiber, Layer } from "effect"
import { expect, test } from "vitest"
import { SessionStore } from "../modules/session/usecases/session-store.ts"
import { projectHandlers } from "./handlers/project.ts"
import { layerSessionServices, sessionHandlers } from "./handlers/session.ts"
import { settingHandlers } from "./handlers/setting.ts"
import { transcriptHandlers } from "./handlers/transcript.ts"
import { idle, itemsOf, running, said, sessionOf } from "./test-scripts.ts"
import { type ClientOf, newDatabase, testServerFor } from "./test-server.ts"
import { until } from "./test-waits.ts"

const SessionHarnessRpcs = ProjectRpcs.merge(SessionRpcs, SettingRpcs, TranscriptRpcs)
type Client = ClientOf<typeof SessionHarnessRpcs>
const { withServer } = testServerFor(
  SessionHarnessRpcs,
  Layer.mergeAll(projectHandlers, sessionHandlers, settingHandlers, transcriptHandlers),
  layerSessionServices,
)

const answered = (text: string): readonly HarnessOutput[] => [running, said(text), idle]

const opencodeProgram = { name: "opencode", path: "/bin/opencode", install: "install opencode" }

const model = (value: string) => ({
  value,
  name: value,
  description: null,
  efforts: [],
  older: false,
})

const newGate = () => ({
  reached: Effect.runSync(Deferred.make<void>()),
  release: Effect.runSync(Deferred.make<void>()),
})

const held = (gate: ReturnType<typeof newGate>) =>
  Deferred.succeed(gate.reached, undefined).pipe(Effect.andThen(Deferred.await(gate.release)))

const opencodeOptions = {
  model: { values: [model("oc-model")], default: "oc-model" },
  effort: { values: [], default: "oc-effort" },
  permissionMode: { values: [], default: "manual" },
}

const answersOf = (items: readonly TranscriptItem[]) =>
  items.flatMap((item) => (item.type === "message" && item.role === "assistant" ? [item.text] : []))

const untilSaid = (client: Client, sessionId: string) =>
  until(itemsOf(client, sessionId), (items) => answersOf(items).length > 0)

test("sessions on two harnesses run their turns side by side, each on its own harness", async () => {
  const claudeStarts: StartInput[] = []
  const opencodeStarts: StartInput[] = []
  const said = await withServer(
    (client) =>
      Effect.gen(function* () {
        const create = (harness: "claude" | "opencode") =>
          Effect.gen(function* () {
            const session = yield* client["session.create"]({ projectPath: "/p" })
            return yield* client["session.setHarness"]({ sessionId: session.id, harness })
          })
        const sessions = [
          yield* create("claude"),
          yield* create("opencode"),
          yield* create("claude"),
          yield* create("opencode"),
        ]
        yield* Effect.forEach(
          sessions,
          (session) =>
            client["session.sendMessage"]({
              sessionId: session.id,
              messageId: `m-${session.id}`,
              text: "go",
            }),
          { concurrency: "unbounded" },
        )
        return yield* Effect.forEach(sessions, (session) =>
          Effect.map(untilSaid(client, session.id), (items) => ({
            harness: session.harness,
            text: answersOf(items).at(-1),
          })),
        )
      }),
    {
      harnesses: [
        layerScripted([answered("on claude")], { id: "claude", cycle: true, starts: claudeStarts }),
        layerScripted([answered("on opencode")], {
          id: "opencode",
          program: opencodeProgram,
          cycle: true,
          starts: opencodeStarts,
        }),
      ],
    },
  )

  expect(said).toEqual([
    { harness: "claude", text: "on claude" },
    { harness: "opencode", text: "on opencode" },
    { harness: "claude", text: "on claude" },
    { harness: "opencode", text: "on opencode" },
  ])
  expect(claudeStarts).toHaveLength(2)
  expect(opencodeStarts).toHaveLength(2)
})

test("a new session takes the project's defaults, else the settings', else the harness's own when the stored one is no longer offered", async () => {
  const settings = JSON.stringify({
    claude: { model: "scripted-large", effort: "high", permissionMode: "no-longer-offered" },
  })
  const sessions = await withServer(
    (client) =>
      Effect.gen(function* () {
        yield* until(client["setting.get"]({ path: "claude.model" }), (model) => model !== null)
        yield* client["project.open"]({ path: "/p" })
        yield* client["project.setDefaults"]({
          path: "/p",
          defaults: {
            diagramTheme: null,
            harness: null,
            runOptions: {
              claude: { ...noRunDefaults, model: "scripted" },
              opencode: noRunDefaults,
              agy: noRunDefaults,
            },
          },
        })
        return {
          project: yield* client["session.create"]({ projectPath: "/p" }),
          other: yield* client["session.create"]({ projectPath: "/other" }),
        }
      }),
    { settings: [settings], scripted: { id: "claude" } },
  )

  expect(sessions.project).toMatchObject({
    model: "scripted",
    effort: "high",
    permissionMode: "ask",
  })
  expect(sessions.other).toMatchObject({
    model: "scripted-large",
    effort: "high",
    permissionMode: "ask",
  })
})

test("a new session runs on the project's harness over the settings' one, and on an installed one over both", async () => {
  const harnesses = (opencodePath: string | null) => [
    layerScripted([], { id: "claude" }),
    layerScripted([], { id: "opencode", program: { ...opencodeProgram, path: opencodePath } }),
  ]
  const create = (opencodePath: string | null) =>
    withServer(
      (client) =>
        Effect.gen(function* () {
          yield* client["project.open"]({ path: "/p" })
          yield* client["project.setDefaults"]({
            path: "/p",
            defaults: {
              diagramTheme: null,
              harness: "opencode",
              runOptions: { claude: noRunDefaults, opencode: noRunDefaults, agy: noRunDefaults },
            },
          })
          const project = yield* client["session.create"]({ projectPath: "/p" })
          const other = yield* client["session.create"]({ projectPath: "/other" })
          return [project.harness, other.harness]
        }),
      { harnesses: harnesses(opencodePath), settings: [JSON.stringify({})] },
    )

  expect(await create("/bin/opencode")).toEqual(["opencode", "claude"])
  expect(await create(null)).toEqual(["claude", "claude"])
})

test("a session whose harness is no longer installed keeps its transcript and refuses messages, naming the program", async () => {
  const db = newDatabase()
  const opencode = (path: string | null) => [
    layerScripted([answered("on opencode")], {
      id: "opencode",
      program: { ...opencodeProgram, path },
    }),
  ]
  const sessionId = await withServer(
    (client) =>
      Effect.gen(function* () {
        const session = yield* client["session.create"]({ projectPath: "/p" })
        yield* client["session.sendMessage"]({ sessionId: session.id, messageId: "m", text: "go" })
        yield* untilSaid(client, session.id)
        return session.id
      }),
    { db, harnesses: opencode("/bin/opencode") },
  )

  const after = await withServer(
    (client) =>
      Effect.gen(function* () {
        const refused = yield* client["session.sendMessage"]({
          sessionId,
          messageId: "m2",
          text: "again",
        }).pipe(Effect.flip)
        return { refused, items: yield* itemsOf(client, sessionId) }
      }),
    { db, harnesses: opencode(null) },
  )

  expect(after.refused).toMatchObject({
    _tag: "HarnessNotInstalled",
    harness: "opencode",
    program: "opencode",
  })
  expect(answersOf(after.items)).toEqual(["on opencode"])
})

test("the harness changes only before the first message, and takes that harness's default run options", async () => {
  const result = await withServer(
    (client) =>
      Effect.gen(function* () {
        const session = yield* client["session.create"]({ projectPath: "/p" })
        const switched = yield* client["session.setHarness"]({
          sessionId: session.id,
          harness: "opencode",
        })
        yield* client["session.sendMessage"]({ sessionId: session.id, messageId: "m", text: "go" })
        const refused = yield* client["session.setHarness"]({
          sessionId: session.id,
          harness: "claude",
        }).pipe(Effect.flip)
        return { switched, refused }
      }),
    {
      harnesses: [
        layerScripted([], { id: "claude" }),
        layerScripted([answered("hi")], {
          id: "opencode",
          program: opencodeProgram,
          runOptions: {
            model: { values: [], default: "oc-model" },
            effort: { values: [], default: "oc-effort" },
            permissionMode: { values: [], default: "manual" },
          },
        }),
      ],
    },
  )

  expect(result.switched).toMatchObject({
    harness: "opencode",
    model: "oc-model",
    effort: "oc-effort",
    permissionMode: "manual",
  })
  expect(result.refused).toMatchObject({ _tag: "SessionAlreadyStarted" })
})

test("a resume ID a run reports after the session moved to another harness is not kept", async () => {
  const providerSessionId = await withServer(
    (client) =>
      Effect.gen(function* () {
        const session = yield* client["session.create"]({ projectPath: "/p" })
        yield* client["session.setHarness"]({ sessionId: session.id, harness: "opencode" })
        yield* (yield* SessionStore).setProviderSessionId(session.id, "claude", "claude-id")
        return (yield* sessionOf(client, session.id)).providerSessionId
      }),
    {
      harnesses: [
        layerScripted([], { id: "claude" }),
        layerScripted([], { id: "opencode", program: opencodeProgram }),
      ],
    },
  )

  expect(providerSessionId).toBeNull()
})

test("a harness change refused because the first message started meanwhile leaves that message's run going", async () => {
  const gate = newGate()
  const closed: string[] = []
  const result = await withServer(
    (client) =>
      Effect.gen(function* () {
        const session = yield* client["session.create"]({ projectPath: "/p" })
        const change = yield* Effect.forkChild(
          client["session.setHarness"]({ sessionId: session.id, harness: "opencode" }).pipe(
            Effect.flip,
          ),
        )
        yield* Deferred.await(gate.reached)
        yield* client["session.sendMessage"]({ sessionId: session.id, messageId: "m", text: "go" })
        yield* untilSaid(client, session.id)
        yield* Deferred.succeed(gate.release, undefined)
        const refused = yield* Fiber.join(change)
        const running = yield* sessionOf(client, session.id)
        return { refused, running, closed: [...closed] }
      }),
    {
      harnesses: [
        layerScripted([answered("on claude")], { id: "claude", closed }),
        layerScripted([], {
          id: "opencode",
          program: opencodeProgram,
          runOptions: opencodeOptions,
          beforeRunOptions: held(gate),
        }),
      ],
    },
  )

  expect(result.refused).toMatchObject({ _tag: "SessionAlreadyStarted" })
  expect(result.running).toMatchObject({ harness: "claude" })
  expect(result.closed).toEqual([])
})

test("run options checked against the session's harness are refused when another harness was picked meanwhile", async () => {
  const gate = newGate()
  let hold = false
  const result = await withServer(
    (client) =>
      Effect.gen(function* () {
        const session = yield* client["session.create"]({ projectPath: "/p" })
        hold = true
        const change = yield* Effect.forkChild(
          client["session.setRunOptions"]({
            sessionId: session.id,
            options: { model: "c-other" },
          }).pipe(Effect.flip),
        )
        yield* Deferred.await(gate.reached)
        yield* client["session.setHarness"]({ sessionId: session.id, harness: "opencode" })
        yield* Deferred.succeed(gate.release, undefined)
        const refused = yield* Fiber.join(change)
        const after = yield* sessionOf(client, session.id)
        return { refused, after }
      }),
    {
      harnesses: [
        layerScripted([], {
          id: "claude",
          runOptions: {
            model: {
              values: [model("c-model"), model("c-other")],
              default: "c-model",
            },
            effort: { values: [], default: "c-effort" },
            permissionMode: { values: [], default: "default" },
          },
          beforeRunOptions: Effect.suspend(() => (hold ? held(gate) : Effect.void)),
        }),
        layerScripted([], {
          id: "opencode",
          program: opencodeProgram,
          runOptions: opencodeOptions,
        }),
      ],
    },
  )

  expect(result.refused).toMatchObject({ _tag: "RunOptionNotOffered", option: "model" })
  expect(result.after).toMatchObject({ harness: "opencode", model: "oc-model" })
})

test("run options checked before the session went to another harness and back are refused", async () => {
  const gate = newGate()
  let hold = false
  const result = await withServer(
    (client) =>
      Effect.gen(function* () {
        const session = yield* client["session.create"]({ projectPath: "/p" })
        hold = true
        const change = yield* Effect.forkChild(
          client["session.setRunOptions"]({
            sessionId: session.id,
            options: { model: "c-other" },
          }).pipe(Effect.flip),
        )
        yield* Deferred.await(gate.reached)
        yield* client["session.setHarness"]({ sessionId: session.id, harness: "opencode" })
        hold = false
        yield* client["session.setHarness"]({ sessionId: session.id, harness: "claude" })
        yield* client["session.setRunOptions"]({
          sessionId: session.id,
          options: { permissionMode: "plan" },
        })
        yield* Deferred.succeed(gate.release, undefined)
        const refused = yield* Fiber.join(change)
        const after = yield* sessionOf(client, session.id)
        return { refused, after }
      }),
    {
      harnesses: [
        layerScripted([], {
          id: "claude",
          runOptions: {
            model: {
              values: [model("c-model"), model("c-other")],
              default: "c-model",
            },
            effort: { values: [], default: "c-effort" },
            permissionMode: {
              values: [
                { value: "default", name: "Default", description: null },
                { value: "plan", name: "Plan", description: null },
              ],
              default: "default",
            },
          },
          beforeRunOptions: Effect.suspend(() => (hold ? held(gate) : Effect.void)),
        }),
        layerScripted([], {
          id: "opencode",
          program: opencodeProgram,
          runOptions: opencodeOptions,
        }),
      ],
    },
  )

  expect(result.refused).toMatchObject({ _tag: "RunOptionNotOffered", option: "model" })
  expect(result.after).toMatchObject({
    harness: "claude",
    model: "c-model",
    permissionMode: "plan",
  })
})
