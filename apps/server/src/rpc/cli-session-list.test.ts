import { relative } from "node:path"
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

test(
  "inside a session, ivin session list lists the other sessions of its project, and refuses --project",
  () =>
    withCliServer(async (socketPath, run) => {
      const caller = await run(createSession("/p"))
      const other = await run(createSession("/p"))
      await run(createSession("/q"))
      const env = { IVIN_SOCKET: socketPath, IVIN_SESSION_ID: caller.id }
      const listed = await runCli(["session", "list"], env)
      const elsewhere = await runCli(["session", "list", "--project", "/q"], env)

      expect(listed.code).toBe(0)
      expect(
        listed.stdout
          .trim()
          .split("\n")
          .map((line) => line.split(" ")[0]),
      ).toEqual([other.id])
      expect(elsewhere.code).toBe(2)
      expect(elsewhere.stderr).toContain("--project works only outside an ivin session")
    }),
  10_000,
)

test("outside a session, --project takes a relative path or one ending in a slash", async () => {
  await withCliServer(async (socketPath, run) => {
    const session = await run(createSession("/p"))
    const env = { IVIN_SOCKET: socketPath, IVIN_SESSION_ID: "" }
    for (const project of [relative(process.cwd(), "/p"), "/p/"]) {
      const listed = await runCli(["session", "list", "--project", project], env)
      expect(listed.stdout).toContain(session.id)
    }
  })
}, 10_000)
