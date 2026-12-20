import { PluginRpcs } from "@ivin/contracts/plugin"
import { layerHarnesses, layerScripted } from "@ivin/harness"
import { Layer } from "effect"
import { expect, test, vi } from "vitest"
import { cliServerFor, runCli } from "./cli-server.ts"
import { pluginHandlers } from "./handlers/plugin.ts"
import { layerProjectServices } from "./handlers/project.ts"
import { layerTabServices } from "./handlers/tab.ts"
import { hostEntry } from "./plugin-ctx-server.ts"
import { layerPluginProjects } from "./plugin-projects.ts"
import { layerPluginServices } from "./plugin-services.ts"
import { layerPluginSettingDeclarations } from "./plugin-setting-declarations.ts"
import { packageJson, tempDir, writePlugin } from "./plugin-test-server.ts"

const { withCliServer } = cliServerFor(
  PluginRpcs,
  pluginHandlers,
  layerPluginServices.pipe(
    Layer.provideMerge(layerTabServices),
    Layer.provideMerge(layerPluginSettingDeclarations),
    Layer.provideMerge(layerPluginProjects),
    Layer.provideMerge(layerProjectServices),
    Layer.provideMerge(layerHarnesses([layerScripted([])])),
  ),
)

// Starts the plugin host and compiles with Rolldown.
vi.setConfig({ testTimeout: 60_000 })

test("ivin run runs a server half's command and prints its result as JSON", async () => {
  const ivinHome = tempDir("home")
  writePlugin(ivinHome, "calc", {
    "package.json": packageJson({ id: "calc", server: "src/server.ts" }),
    "src/server.ts": `export const activate = (ctx) => {
  ctx.commands.register("calc.add", ({ a, b }) => ({ sum: a + b }))
}`,
  })

  const { ran, unknown } = await withCliServer(
    async (socketPath) => {
      const env = { IVIN_SOCKET: socketPath }
      await expect
        .poll(
          async () => (await runCli(["run", "calc.add", "--args", '{"a":2,"b":3}'], env)).code,
          {
            timeout: 30_000,
          },
        )
        .toBe(0)
      return {
        ran: await runCli(["run", "calc.add", "--args", '{"a":2,"b":3}'], env),
        unknown: await runCli(["run", "nope"], env),
      }
    },
    { ivinHome, pluginHostEntry: hostEntry },
  )

  expect(JSON.parse(ran.stdout)).toEqual({ sum: 5 })
  expect(unknown.code).toBe(1)
  expect(unknown.stderr).toContain("No plugin registered the command nope")
})

test("ivin plugin commands lists each server command with its plugin and description", async () => {
  const ivinHome = tempDir("home")
  writePlugin(ivinHome, "calc", {
    "package.json": packageJson({ id: "calc", server: "src/server.ts" }),
    "src/server.ts": `export const activate = (ctx) => {
  ctx.commands.register("calc.add", ({ a, b }) => ({ sum: a + b }), { description: "{ a, b }. Returns { sum }." })
  ctx.commands.register("reset", () => null)
}`,
  })

  const listed = await withCliServer(
    async (socketPath) => {
      const env = { IVIN_SOCKET: socketPath }
      await expect
        .poll(async () => (await runCli(["plugin", "commands", "--json"], env)).stdout, {
          timeout: 30_000,
        })
        .toContain("calc.reset")
      return runCli(["plugin", "commands", "--json"], env)
    },
    { ivinHome, pluginHostEntry: hostEntry },
  )

  const { commands } = JSON.parse(listed.stdout) as {
    commands: ReadonlyArray<{ command: string; plugin: string; description: string | null }>
  }
  expect(commands.filter(({ plugin }) => plugin === "calc")).toEqual([
    { command: "calc.add", plugin: "calc", description: "{ a, b }. Returns { sum }." },
    { command: "calc.reset", plugin: "calc", description: null },
  ])
})
