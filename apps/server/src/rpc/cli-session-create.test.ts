import { ServerRpcs } from "@ivin/contracts/server"
import { SessionRpcs } from "@ivin/contracts/session"
import { layerHarnesses, layerScripted } from "@ivin/harness"
import { Effect, Layer } from "effect"
import { expect, test } from "vitest"
import { createSession } from "../modules/session/usecases/create-session.ts"
import { listSessions } from "../modules/session/usecases/list-sessions.ts"
import { Database } from "../shared/adapters/database.ts"
import { cliServerFor, runCli } from "./cli-server.ts"
import { layerServerServices, serverHandlers } from "./handlers/server.ts"
import { layerSessionServices, sessionHandlers } from "./handlers/session.ts"
import { trustEveryFolder } from "./trust-every-folder.ts"

const { withCliServer } = cliServerFor(
  SessionRpcs.merge(ServerRpcs),
  Layer.mergeAll(sessionHandlers, serverHandlers),
  layerServerServices.pipe(
    Layer.provideMerge(layerSessionServices),
    Layer.provideMerge(
      layerHarnesses([
        layerScripted([[]], { cycle: true }),
        layerScripted([], { id: "codex", program: { name: "codex", path: null, install: "" } }),
      ]),
    ),
  ),
)

test(
  "ivin session harnesses lists what an installed harness offers, and session create takes it",
  () =>
    withCliServer(async (socketPath, run) => {
      await run(Effect.map(Database, trustEveryFolder))
      const parent = await run(createSession("/p"))
      const env = { IVIN_SOCKET: socketPath, IVIN_SESSION_ID: parent.id }
      const [listed, created, notOffered, invalid] = await Promise.all([
        runCli(["session", "harnesses", "--json"], env),
        runCli(["session", "create", "go", "--model", "scripted-large", "--json"], env),
        runCli(["session", "create", "go", "--model", "nope", "--json"], env),
        runCli(["session", "create", "go", "--worktree", "nope"], env),
      ])

      const { harnesses } = JSON.parse(listed.stdout)
      expect(harnesses).toMatchObject([{ id: "scripted", models: [{ value: "scripted" }, {}] }])
      const { sessionId } = JSON.parse(created.stdout)
      const sessions = await run(listSessions("/p"))
      expect(sessions).toHaveLength(2)
      expect(sessions.find(({ id }) => id === sessionId)).toMatchObject({
        parentSessionId: parent.id,
        model: "scripted-large",
      })
      expect(JSON.parse(notOffered.stdout).error.reason).toBe("runOptionNotOffered")
      expect(invalid.code).toBe(2)
    }),
  15_000,
)
