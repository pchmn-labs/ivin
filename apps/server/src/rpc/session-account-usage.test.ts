import { SessionRpcs } from "@ivin/contracts/session"
import { type ScriptedElement, type ScriptedOptions, scriptedFailure } from "@ivin/harness"
import type { StartInput } from "@ivin/harness"
import { Duration, Effect } from "effect"
import { expect, test } from "vitest"
import { readAccountUsage } from "../modules/session/usecases/read-account-usage.ts"
import { layerSessionServices, sessionHandlers } from "./handlers/session.ts"
import { testServerFor } from "./test-server.ts"

const { withServer } = testServerFor(SessionRpcs, sessionHandlers, layerSessionServices)

const REPORT = "Current session: 9% used\nCurrent week (all models): 27% used"
const answered: ScriptedElement[] = [
  { type: "message_read", messageId: "m" },
  { type: "assistant_text", text: REPORT, raw: null },
  { type: "status", status: "idle", raw: null },
]

test("the usage is the harness's answer to /usage, from a process apart from the session", async () => {
  const starts: StartInput[] = []
  const sent: NonNullable<ScriptedOptions["sent"]> = []
  const closed: string[] = []
  const { created, text, listed } = await withServer(
    (client) =>
      Effect.gen(function* () {
        const created = yield* client["session.create"]({ projectPath: "/p" })
        const text = yield* client["session.readAccountUsage"]({ sessionId: created.id })
        const listed = yield* client["session.list"]({ projectPath: "/p" })
        return { created, text, listed }
      }),
    { turns: [answered], scripted: { starts, sent, closed } },
  )

  expect(text).toBe(REPORT)
  expect(starts).toHaveLength(1)
  expect(starts[0]).toMatchObject({ cwd: "/p", providerSessionId: null, persist: false })
  expect(starts[0]!.sessionId).not.toBe(created.id)
  expect(sent.map((s) => s.text)).toEqual(["/usage"])
  expect(closed).toEqual([starts[0]!.sessionId])
  expect(listed).toEqual([created])
})

test("an error from the harness fails with AccountUsageNotRead, and its process stops", async () => {
  const closed: string[] = []
  const error = await withServer(
    (client) =>
      Effect.gen(function* () {
        const created = yield* client["session.create"]({ projectPath: "/p" })
        return yield* Effect.flip(client["session.readAccountUsage"]({ sessionId: created.id }))
      }),
    { turns: [[scriptedFailure("not signed in")]], scripted: { closed } },
  )

  expect(error).toMatchObject({ _tag: "AccountUsageNotRead", reason: "failed" })
  expect(closed).toHaveLength(1)
})

test("a process that does not answer in time fails with a timeout, and stops", async () => {
  const closed: string[] = []
  const error = await withServer(
    (client) =>
      Effect.gen(function* () {
        const created = yield* client["session.create"]({ projectPath: "/p" })
        return yield* Effect.flip(readAccountUsage(created.id, Duration.millis(50)))
      }),
    { turns: [[{ type: "status", status: "running", raw: null }]], scripted: { closed } },
  )

  expect(error).toMatchObject({ _tag: "AccountUsageNotRead", reason: "timeout" })
  expect(closed).toHaveLength(1)
})

test("concurrent reads for the same harness share one process and its answer", async () => {
  const starts: StartInput[] = []
  const texts = await withServer(
    (client) =>
      Effect.gen(function* () {
        const first = yield* client["session.create"]({ projectPath: "/p" })
        const second = yield* client["session.create"]({ projectPath: "/p" })
        return yield* Effect.all(
          [first, second].map((session) =>
            client["session.readAccountUsage"]({ sessionId: session.id }),
          ),
          { concurrency: "unbounded" },
        )
      }),
    { turns: [answered], scripted: { starts } },
  )

  expect(texts).toEqual([REPORT, REPORT])
  expect(starts).toHaveLength(1)
})
