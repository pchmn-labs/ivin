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

test("ivin run runs a server half's method and prints its result as JSON", async () => {
  const ivinHome = tempDir("home")
  writePlugin(ivinHome, "calc", {
    "package.json": packageJson({ id: "calc", server: "src/server.ts" }),
    "src/server.ts": `export const activate = (ctx) => {
  ctx.methods.register(
    "add",
    { args: { type: "object", properties: { a: { type: "number" } }, required: ["a", "b"] } },
    ({ a, b }) => ({ sum: a + b }),
  )
}`,
  })

  const { ran, wrong, unknown } = await withCliServer(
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
        wrong: await runCli(["run", "calc.add", "--args", '{"a":"2","b":3}', "--json"], env),
        unknown: await runCli(["run", "nope"], env),
      }
    },
    { ivinHome, pluginHostEntry: hostEntry },
  )

  expect(JSON.parse(ran.stdout)).toEqual({ sum: 5 })
  expect(wrong.code).toBe(1)
  expect(`${wrong.stdout}${wrong.stderr}`).toContain("invalid_args")
  expect(`${wrong.stdout}${wrong.stderr}`).toContain("a must be number")
  expect(unknown.code).toBe(1)
  expect(unknown.stderr).toContain("No plugin registered the method nope")
})

test("ivin plugin methods lists each method with its plugin, description and schema", async () => {
  const ivinHome = tempDir("home")
  writePlugin(ivinHome, "calc", {
    "package.json": packageJson({ id: "calc", server: "src/server.ts" }),
    "src/server.ts": `export const activate = (ctx) => {
  ctx.methods.register("add", { description: "Returns { sum }.", args: { type: "object" } }, ({ a, b }) => ({ sum: a + b }))
  ctx.methods.register("reset", {}, () => null)
}`,
  })

  const listed = await withCliServer(
    async (socketPath) => {
      const env = { IVIN_SOCKET: socketPath }
      await expect
        .poll(async () => (await runCli(["plugin", "methods", "--json"], env)).stdout, {
          timeout: 30_000,
        })
        .toContain("calc.reset")
      return runCli(["plugin", "methods", "--json"], env)
    },
    { ivinHome, pluginHostEntry: hostEntry },
  )

  const { methods } = JSON.parse(listed.stdout) as {
    methods: ReadonlyArray<{ method: string; plugin: string; description: string | null }>
  }
  expect(methods.filter(({ plugin }) => plugin === "calc")).toEqual([
    {
      method: "calc.add",
      plugin: "calc",
      description: "Returns { sum }.",
      args: { type: "object" },
      agentTool: false,
    },
    { method: "calc.reset", plugin: "calc", description: null, agentTool: false },
  ])
})
