import { PluginRpcs } from "@ivin/contracts/plugin"
import { Stream } from "effect"
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { expect, test } from "vitest"
import { listPlugins } from "../modules/plugin/usecases/list-plugins.ts"
import { cliServerFor, runCli } from "./cli-server.ts"
import { layerPluginDomainServices, pluginHandlers } from "./handlers/plugin.ts"

const { withCliServer } = cliServerFor(PluginRpcs, pluginHandlers, layerPluginDomainServices)

const homeWithBrokenPlugin = () => {
  const home = mkdtempSync(join(tmpdir(), "ivin-home-"))
  const folder = join(home, "plugins", "broken")
  mkdirSync(folder, { recursive: true })
  writeFileSync(join(folder, "package.json"), JSON.stringify({ ivin: { id: "broken" } }))
  return home
}

test("ivin plugin logs prints why a plugin failed to load", async () => {
  const ivinHome = homeWithBrokenPlugin()
  const run = await withCliServer(
    async (socketPath, run) => {
      await run(Stream.runDrain(listPlugins))
      return runCli(["plugin", "logs", "broken"], { IVIN_SOCKET: socketPath })
    },
    { ivinHome },
  )

  expect(run.code).toBe(0)
  expect(run.stdout).toContain("package.json names no half")
}, 10_000)

test("a plugin that never failed has an empty log, and a missing id exits 2", async () => {
  const ivinHome = mkdtempSync(join(tmpdir(), "ivin-home-"))
  const [empty, missing] = await withCliServer(
    (socketPath) =>
      Promise.all([
        runCli(["plugin", "logs", "fine", "--json"], { IVIN_SOCKET: socketPath }),
        runCli(["plugin", "logs"], { IVIN_SOCKET: socketPath }),
      ]),
    { ivinHome },
  )

  expect(JSON.parse(empty.stdout)).toEqual({ ok: true, id: "fine", lines: [] })
  expect(missing.code).toBe(2)
  expect(missing.stderr).toContain("ivin plugin logs needs a plugin id")
}, 10_000)

test("ivin plugin list shows each plugin's halves, description and folder, and a plugin whose manifest is invalid as failed", async () => {
  const ivinHome = homeWithBrokenPlugin()
  const folder = join(ivinHome, "plugins", "serverside")
  mkdirSync(join(folder, "src"), { recursive: true })
  writeFileSync(
    join(folder, "package.json"),
    JSON.stringify({
      description: "Runs beside ivin.",
      ivin: { id: "serverside", server: "src/server.ts" },
    }),
  )
  writeFileSync(join(folder, "src/server.ts"), "export const activate = () => {}")

  const [run, text] = await withCliServer(
    async (socketPath) => [
      await runCli(["plugin", "list", "--json"], { IVIN_SOCKET: socketPath }),
      await runCli(["plugin", "list"], { IVIN_SOCKET: socketPath }),
    ],
    { ivinHome },
  )

  expect(text.stdout).toContain("in: every project\n  Runs beside ivin.")
  expect(JSON.parse(run.stdout)).toEqual({
    ok: true,
    plugins: [
      {
        id: "broken",
        name: "broken",
        source: "user",
        ui: "failed",
        server: "failed",
        folder: join(ivinHome, "plugins", "broken"),
      },
      // No plugin host runs in this server.
      {
        id: "serverside",
        name: "serverside",
        description: "Runs beside ivin.",
        source: "user",
        ui: "none",
        server: "disabled",
        group: "shared",
        folder,
        permissions: { harness: [], exec: [], fetch: [], sessions: [], methods: [] },
      },
    ],
  })
}, 10_000)
