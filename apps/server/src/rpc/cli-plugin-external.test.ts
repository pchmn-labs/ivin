import { PluginRpcs } from "@ivin/contracts/plugin"
import { existsSync } from "node:fs"
import { join } from "node:path"
import { expect, test, vi } from "vitest"
import { cliServerFor, runCli } from "./cli-server.ts"
import { layerPluginDomainServices, pluginHandlers } from "./handlers/plugin.ts"
import { commitFiles, git, hello, prefixed, repository } from "./plugin-repository.ts"
import { tempDir } from "./plugin-test-server.ts"

const { withCliServer } = cliServerFor(PluginRpcs, pluginHandlers, layerPluginDomainServices)

vi.setConfig({ testTimeout: 60_000 })

test("ivin plugin install, update and uninstall an external plugin, which waits for trust in the app", async () => {
  const ivinHome = tempDir("home")
  const repo = repository(prefixed("hello", hello("v1")))
  const first = git(repo, "rev-parse", "HEAD")

  const runs = await withCliServer(
    async (socketPath) => {
      const env = { IVIN_SOCKET: socketPath }
      const installed = await runCli(["plugin", "install", repo, "--path", "hello"], env)
      const latest = commitFiles(repo, prefixed("hello", hello("v2")))
      const updated = await runCli(["plugin", "update", "hello"], env)
      const uninstalled = await runCli(["plugin", "uninstall", "hello"], env)
      const missing = await runCli(["plugin", "uninstall", "hello"], env)
      return { installed, latest, updated, uninstalled, missing }
    },
    { ivinHome },
  )

  expect(runs.installed.code).toBe(0)
  expect(runs.installed.stdout).toContain(
    `Installed plugin hello at ${first.slice(0, 12)}. It runs once you trust it in ivin`,
  )
  expect(runs.updated.stdout).toContain(`Updated plugin hello to ${runs.latest.slice(0, 12)}.`)
  expect(runs.uninstalled.code).toBe(0)
  expect(existsSync(join(ivinHome, "external-plugins", "hello"))).toBe(false)
  expect(runs.missing.code).toBe(1)
  expect(runs.missing.stderr).toContain("No external plugin has the id hello.")
})

test("ivin plugin install prints why it failed and exits 1", async () => {
  const ivinHome = tempDir("home")
  const repo = repository({ "README.md": "nothing" })

  const run = await withCliServer(
    (socketPath) =>
      runCli(["plugin", "install", repo, "--ref", "nope"], { IVIN_SOCKET: socketPath }),
    { ivinHome },
  )

  expect(run.code).toBe(1)
  expect(run.stderr).toContain(`Could not fetch ${repo}:`)
})
