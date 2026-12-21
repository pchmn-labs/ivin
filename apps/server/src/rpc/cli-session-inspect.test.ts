import { SessionRpcs } from "@ivin/contracts/session"
import { layerHarnesses, layerScripted } from "@ivin/harness"
import { Layer } from "effect"
import { expect, test } from "vitest"
import { createSession } from "../modules/session/usecases/create-session.ts"
import { cliServerFor, runCli } from "./cli-server.ts"
import { layerSessionServices, sessionHandlers } from "./handlers/session.ts"

const { withCliServer } = cliServerFor(
  SessionRpcs,
  sessionHandlers,
  layerSessionServices.pipe(Layer.provideMerge(layerHarnesses([layerScripted([])]))),
)

// IVIN_SESSION_ID is set even outside a session, as the tests may themselves run in an ivin session's agent.
const inspect = (args: (id: string) => readonly string[]) =>
  withCliServer(async (socketPath, run) => {
    const session = await run(createSession("/p"))
    return runCli(["session", "inspect", ...args(session.id)], {
      IVIN_SOCKET: socketPath,
      IVIN_SESSION_ID: "",
    })
  })

test("ivin session inspect prints the session and says nothing was recorded", async () => {
  const run = await inspect((id) => [id])

  expect(run.code).toBe(0)
  expect(run.stdout).toContain("Harness: scripted")
  expect(run.stdout).toContain("Recording: none")
}, 10_000)

test("--events --json prints the session's events", async () => {
  const run = await inspect((id) => [id, "--events", "--json"])

  expect(JSON.parse(run.stdout)).toMatchObject({ ok: true, events: [], items: null })
}, 10_000)

test("an unknown session exits 1, and a --type alone or unknown to what is read exits 2", async () => {
  const unknown = await inspect(() => ["nope"])
  const typeAlone = await inspect((id) => [id, "--type", "tool_call"])
  const itemOfEventType = await inspect((id) => [id, "--items", "--type", "user_message"])

  expect(unknown.code).toBe(1)
  expect(unknown.stderr).toContain('No session has the id "nope"')
  expect(typeAlone.code).toBe(2)
  expect(itemOfEventType.code).toBe(2)
  expect(itemOfEventType.stderr).toContain("message, thinking, tool_call")
}, 10_000)
