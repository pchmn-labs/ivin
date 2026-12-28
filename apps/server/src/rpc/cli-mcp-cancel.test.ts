import { PluginRpcs } from "@ivin/contracts/plugin"
import { layerHarnesses, layerScripted } from "@ivin/harness"
import { Layer } from "effect"
import { spawn } from "node:child_process"
import { createInterface } from "node:readline"
import { expect, inject, test, vi } from "vitest"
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

const writeSlowPlugin = () => {
  const ivinHome = tempDir("home")
  writePlugin(ivinHome, "slow", {
    "package.json": packageJson({
      id: "slow",
      server: "src/server.ts",
      agentInstructions: "Wait with slow_wait.",
    }),
    "src/server.ts": `export const activate = (ctx) => {
  const calls = []
  ctx.methods.register(
    "wait",
    { description: "Waits until cancelled", agentTool: true, args: { type: "object" } },
    async (_args, { signal }) => {
      const call = { aborted: false }
      calls.push(call)
      await new Promise((resolve) => signal.addEventListener("abort", resolve))
      call.aborted = true
      return "done"
    },
  )
  ctx.methods.register("calls", {}, () => calls)
}`,
  })
  return ivinHome
}

// Each poll runs the CLI once, which takes seconds on a busy machine.
const patience = { timeout: 15_000 }

// One `ivin mcp` the test writes to line by line, with every message it wrote back.
const startMcp = (env: Record<string, string>) => {
  const child = spawn(process.execPath, [inject("cliPath"), "mcp"], {
    env: { ...process.env, ...env },
  })
  const answers: Array<{ readonly id: unknown; readonly result?: unknown }> = []
  createInterface({ input: child.stdout }).on("line", (line) => answers.push(JSON.parse(line)))
  const closed = new Promise<void>((resolve) => child.on("close", () => resolve()))
  const send = (message: object) =>
    child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", ...message })}\n`)
  return { answers, closed, send, end: () => child.stdin.end() }
}

// The plugin registers its methods one host call each, in no set order.
const untilRegistered = (env: Record<string, string>) =>
  expect
    .poll(async () => (await runCli(["plugin", "methods", "--json"], env)).stdout, {
      timeout: 30_000,
    })
    .toMatch(/slow\.calls[\s\S]*slow\.wait|slow\.wait[\s\S]*slow\.calls/)

const callsOf = async (env: Record<string, string>) => {
  const ran = await runCli(["run", "slow.calls"], env)
  return ran.code === 0 ? (JSON.parse(ran.stdout) as Array<{ aborted: boolean }>) : []
}

test("ivin mcp passes the agent's cancel on to the tool call, aborting its signal, and answers nothing for it", async () => {
  const outcome = await withCliServer(
    async (socketPath) => {
      const env = { IVIN_SOCKET: socketPath, IVIN_SESSION_ID: "s1" }
      await untilRegistered(env)
      const mcp = startMcp(env)
      mcp.send({ id: 1, method: "tools/call", params: { name: "slow_wait", arguments: {} } })
      await expect.poll(() => callsOf(env), patience).toEqual([{ aborted: false }])
      mcp.send({ method: "notifications/cancelled", params: { requestId: 1 } })
      await expect.poll(() => callsOf(env), patience).toEqual([{ aborted: true }])
      mcp.send({ id: 2, method: "ping" })
      await expect.poll(() => mcp.answers.length, patience).toBe(1)
      mcp.end()
      await mcp.closed
      return mcp.answers
    },
    { ivinHome: writeSlowPlugin(), pluginHostEntry: hostEntry },
  )
  expect(outcome.map(({ id }) => id)).toEqual([2])
})

test("ivin mcp gives the agent the plugins' instructions when it connects", async () => {
  const answers = await withCliServer(
    async (socketPath) => {
      const env = { IVIN_SOCKET: socketPath, IVIN_SESSION_ID: "s1" }
      await untilRegistered(env)
      const mcp = startMcp(env)
      mcp.send({ id: 1, method: "initialize", params: {} })
      await expect.poll(() => mcp.answers.length, patience).toBe(1)
      mcp.end()
      await mcp.closed
      return mcp.answers
    },
    { ivinHome: writeSlowPlugin(), pluginHostEntry: hostEntry },
  )
  expect(answers[0]?.result).toMatchObject({
    instructions: expect.stringContaining("## slow\n\nWait with slow_wait."),
  })
})

test("ivin mcp closing while a tool call runs aborts the call's signal", async () => {
  const calls = await withCliServer(
    async (socketPath) => {
      const env = { IVIN_SOCKET: socketPath, IVIN_SESSION_ID: "s1" }
      await untilRegistered(env)
      const mcp = startMcp(env)
      mcp.send({ id: 1, method: "tools/call", params: { name: "slow_wait", arguments: {} } })
      await expect.poll(() => callsOf(env), patience).toEqual([{ aborted: false }])
      mcp.end()
      await mcp.closed
      await expect.poll(() => callsOf(env), patience).toEqual([{ aborted: true }])
      return callsOf(env)
    },
    { ivinHome: writeSlowPlugin(), pluginHostEntry: hostEntry },
  )
  expect(calls).toEqual([{ aborted: true }])
})
