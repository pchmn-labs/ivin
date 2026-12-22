import { Effect, type Schema } from "effect"
import { expect, test, vi } from "vitest"
import { type PluginCtxClient as Client, withPluginServer } from "./plugin-ctx-server.ts"
import { packageJson, tempDir, writePlugin } from "./plugin-test-server.ts"
import { until } from "./test-waits.ts"

// Each test starts the plugin host and compiles with Rolldown.
vi.setConfig({ testTimeout: 60_000 })

const TEAM_PLUGIN = `import { MethodError } from "@ivin/plugin-api/server"
export const activate = (ctx) => {
  let runs = 0
  ctx.methods.register(
    "who",
    { agentTool: true, args: { type: "object", properties: { name: { type: "string" } }, required: ["name"] } },
    (_args, { caller }) => ({ caller, runs: ++runs }),
  )
  ctx.methods.register("limited", {}, () => {
    throw new MethodError("rate_limited", "Wait 30 s.", { seconds: 30 })
  })
}`

const ASKER_PLUGIN = `export const activate = (ctx) => {
  ctx.methods.register("ask", {}, ({ method, args }) =>
    ctx.methods.call(method, args).then(
      (value) => ({ value }),
      ({ name, code, message, details }) => ({ name, code, message, details: details ?? null }),
    ),
  )
}`

const homeWithBoth = () => {
  const home = tempDir("home")
  for (const [id, server] of [
    ["team", TEAM_PLUGIN],
    ["asker", ASKER_PLUGIN],
  ] as const) {
    writePlugin(home, id, {
      "package.json": packageJson({ id, server: "src/server.ts" }),
      "src/server.ts": server,
    })
  }
  return home
}

const untilRegistered = (client: Client) =>
  until(client["plugin.methods"]({}), (methods) =>
    ["asker.ask", "team.who", "team.limited"].every((id) =>
      methods.some(({ method }) => method === id),
    ),
  )

const ask = (client: Client, method: string, args: Schema.Json = null) =>
  client["plugin.callMethod"]({ method: "asker.ask", args: { method, args } })

test("a handler knows who called it: a plugin, the window, ivin run or a session's agent", async () => {
  const callers = await withPluginServer(homeWithBoth(), (client) =>
    Effect.gen(function* () {
      yield* untilRegistered(client)
      const { id: sessionId } = yield* client["session.create"]({ projectPath: "/p" })
      const call = { method: "team.who", args: { name: "ada" } }
      return {
        sessionId,
        plugin: yield* ask(client, "team.who", { name: "ada" }),
        window: yield* client["plugin.callMethod"](call),
        cli: yield* client["plugin.run"](call),
        cliInSession: yield* client["plugin.run"]({ ...call, sessionId }),
        agent: yield* client["plugin.callTool"]({ ...call, sessionId }),
      }
    }),
  )
  const { sessionId } = callers
  expect(callers).toMatchObject({
    plugin: { value: { caller: { kind: "plugin", id: "asker" } } },
    window: { caller: { kind: "window" } },
    cli: { caller: { kind: "cli", sessionId: null } },
    cliInSession: { caller: { kind: "cli", sessionId } },
    agent: { caller: { kind: "agent", sessionId } },
  })
})

test("wrong arguments fail with invalid_args for every caller, and the handler never runs", async () => {
  const result = await withPluginServer(homeWithBoth(), (client) =>
    Effect.gen(function* () {
      yield* untilRegistered(client)
      const { id: sessionId } = yield* client["session.create"]({ projectPath: "/p" })
      const call = { method: "team.who", args: { name: 4 } }
      return {
        plugin: yield* ask(client, "team.who", { name: 4 }),
        window: yield* Effect.flip(client["plugin.callMethod"](call)),
        cli: yield* Effect.flip(client["plugin.run"](call)),
        agent: yield* Effect.flip(client["plugin.callTool"]({ ...call, sessionId })),
        after: yield* client["plugin.callMethod"]({ ...call, args: { name: "ada" } }),
      }
    }),
  )
  const refused = {
    code: "invalid_args",
    details: { fields: [{ field: "name", message: "must be string" }] },
  }
  expect(result).toMatchObject({
    plugin: { ...refused, name: "MethodError", message: "Wrong arguments: name must be string." },
    window: refused,
    cli: refused,
    agent: refused,
    after: { runs: 1 },
  })
})

test("a method's own code and details reach the calling plugin and the window, and a disabled plugin's method is not found", async () => {
  const result = await withPluginServer(homeWithBoth(), (client) =>
    Effect.gen(function* () {
      yield* untilRegistered(client)
      const limited = { method: "team.limited", args: null }
      const toPlugin = yield* ask(client, "team.limited")
      const toWindow = yield* Effect.flip(client["plugin.callMethod"](limited))
      yield* client["plugin.setEnabled"]({ id: "team", enabled: false })
      const off = yield* until(
        ask(client, "team.limited"),
        (answer) => (answer as { code?: string }).code === "not_found",
      )
      const offToWindow = yield* Effect.flip(client["plugin.callMethod"](limited))
      return { toPlugin, toWindow, off, offToWindow }
    }),
  )
  const own = { code: "rate_limited", details: { seconds: 30 } }
  expect(result).toMatchObject({
    toPlugin: { ...own, message: "Wait 30 s." },
    toWindow: { ...own, reason: "Wait 30 s." },
    off: { code: "not_found" },
    offToWindow: { code: "not_found" },
  })
})
