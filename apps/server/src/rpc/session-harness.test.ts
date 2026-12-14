import { noRunDefaults } from "@ivin/contracts/harness"
import type { HarnessOutput, TranscriptItem } from "@ivin/contracts/transcript"
import { layerScripted, type StartInput } from "@ivin/harness"
import { Effect } from "effect"
import { expect, test } from "vitest"
import { idle, itemsOf, running, said } from "./test-scripts.ts"
import { type Client, newDatabase, withServer } from "./test-server.ts"
import { until } from "./test-waits.ts"

const answered = (text: string): readonly HarnessOutput[] => [running, said(text), idle]

const opencodeProgram = { name: "opencode", path: "/bin/opencode", install: "install opencode" }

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
            harness: null,
            runOptions: {
              claude: { ...noRunDefaults, model: "scripted" },
              opencode: noRunDefaults,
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
              harness: "opencode",
              runOptions: { claude: noRunDefaults, opencode: noRunDefaults },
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
