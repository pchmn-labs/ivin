import { SessionRpcs } from "@ivin/contracts/session"
import { Effect } from "effect"
import { mkdtempSync, readdirSync, readFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { expect, test } from "vitest"
import { layerSessionServices, sessionHandlers } from "./handlers/session.ts"
import { idle, running, said, send, untilSession } from "./test-scripts.ts"
import { testServerFor } from "./test-server.ts"
import { until } from "./test-waits.ts"

const { withServer } = testServerFor(SessionRpcs, sessionHandlers, layerSessionServices)

const options = (recordingFolder: string) => ({
  turns: [[running, said("hi"), idle]],
  scripted: { reportSession: true, providerFiles: ["/agent/own/file"] },
  recordingFolder,
})

test("a session's run is recorded, and inspect reads it with the session's events of one type", async () => {
  const recordingFolder = mkdtempSync(join(tmpdir(), "ivin-recordings-"))
  const inspection = await withServer(
    (client) =>
      Effect.gen(function* () {
        const { id } = yield* client["session.create"]({ projectPath: "/p" })
        yield* send(client, id, "m1")
        yield* untilSession(client, id, (session) => session.status === "idle")
        return yield* client["session.inspect"]({
          sessionId: id,
          read: "events",
          type: "assistant_text",
        })
      }),
    options(recordingFolder),
  )

  expect(inspection.providerFiles).toEqual(["/agent/own/file"])
  expect(inspection.items).toBeNull()
  expect(inspection.events?.map((event) => event.type)).toEqual(["assistant_text"])
  const recorded = readFileSync(inspection.recording!, "utf8").trim().split("\n")
  expect(recorded.map((line) => JSON.parse(line).type)).toEqual([
    "status",
    "assistant_text",
    "status",
  ])
})

test("deleting a session deletes its recording", async () => {
  const recordingFolder = mkdtempSync(join(tmpdir(), "ivin-recordings-"))
  const left = await withServer(
    (client) =>
      Effect.gen(function* () {
        const { id } = yield* client["session.create"]({ projectPath: "/p" })
        yield* send(client, id, "m1")
        yield* untilSession(client, id, (session) => session.status === "idle")
        yield* until(
          client["session.inspect"]({ sessionId: id }),
          (inspection) => inspection.recording !== null,
        )
        yield* client["session.delete"]({ sessionId: id })
        return readdirSync(recordingFolder)
      }),
    options(recordingFolder),
  )

  expect(left).toEqual([])
})

test("inspecting an unknown session fails with SessionNotFound", async () => {
  const error = await withServer((client) =>
    client["session.inspect"]({ sessionId: "nope" }).pipe(Effect.flip),
  )

  expect(error._tag).toBe("SessionNotFound")
})
