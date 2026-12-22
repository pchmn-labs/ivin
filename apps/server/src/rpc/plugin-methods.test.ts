import { Effect, type Schema, Stream } from "effect"
import { join } from "node:path"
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

test("a protected method answers its own plugin and one that lists it, and refuses every other caller", async () => {
  const home = tempDir("home")
  const vault = {
    id: "vault",
    server: "src/server.ts",
    protectedMethods: { open: "Open the vault" },
  }
  for (const [id, manifest, server] of [
    [
      "vault",
      vault,
      `export const activate = (ctx) => {
        ctx.methods.register("open", { agentTool: true, args: { type: "object" } }, () => "open")
        ctx.methods.register("own", {}, () => ctx.methods.call("vault.open", {}))
      }`,
    ],
    ["asker", { id: "asker", server: "src/server.ts" }, ASKER_PLUGIN],
    [
      "lister",
      { id: "lister", server: "src/server.ts", permissions: { methods: ["vault.open", "no.one"] } },
      ASKER_PLUGIN,
    ],
  ] as const) {
    writePlugin(home, id, { "package.json": packageJson(manifest), "src/server.ts": server })
  }
  const result = await withPluginServer(home, (client) =>
    Effect.gen(function* () {
      const methods = yield* until(client["plugin.methods"]({}), (listed) =>
        ["asker.ask", "lister.ask", "vault.own"].every((id) =>
          listed.some(({ method }) => method === id),
        ),
      )
      const { id: sessionId } = yield* client["session.create"]({ projectPath: "/p" })
      const call = { method: "vault.open", args: {} }
      const status = yield* client["plugin.status"]()
      return {
        open: methods.find(({ method }) => method === "vault.open"),
        own: yield* client["plugin.callMethod"]({ method: "vault.own", args: null }),
        listed: yield* client["plugin.callMethod"]({
          method: "lister.ask",
          args: { method: "vault.open", args: {} },
        }),
        unlisted: yield* ask(client, "vault.open", {}),
        window: yield* Effect.flip(client["plugin.callMethod"](call)),
        cli: yield* Effect.flip(client["plugin.run"](call)),
        agent: yield* Effect.flip(client["plugin.callTool"]({ ...call, sessionId })),
        log: yield* client["plugin.readLog"]({ id: "asker" }),
        described: status.find(({ id }) => id === "lister")?.methodDescriptions,
      }
    }),
  )
  const refused = { code: "not_permitted" }
  expect(result).toMatchObject({
    open: { agentTool: false, protected: "Open the vault" },
    own: "open",
    listed: { value: "open" },
    unlisted: refused,
    window: refused,
    cli: refused,
    agent: refused,
  })
  expect(result.log.join("\n")).toContain("methods: vault.open")
  expect(result.described).toEqual({ "vault.open": "Open the vault" })
})

test("the trust prompt describes a protected method as the running version does, and again once a reload ends", async () => {
  const home = tempDir("home")
  const project = tempDir("project")
  const writeVault = (description: string, server: string) =>
    writePlugin(home, "vault", {
      "package.json": packageJson({
        id: "vault",
        server: "src/server.ts",
        protectedMethods: { open: description },
      }),
      "src/server.ts": server,
    })
  const opens = `export const activate = (ctx) => { ctx.methods.register("open", {}, () => "open") }`
  writeVault("Open the vault", opens)
  writePlugin(join(project, ".ivin"), "lister", {
    "package.json": packageJson({
      id: "lister",
      server: "src/server.ts",
      permissions: { methods: ["vault.open"] },
    }),
    "src/server.ts": ASKER_PLUGIN,
  })
  const shown = await withPluginServer(
    home,
    (client) =>
      Effect.gen(function* () {
        yield* until(client["plugin.methods"]({}), (listed) =>
          listed.some(({ method }) => method === "vault.open"),
        )
        let latest: string | undefined
        yield* client["plugin.projectPlugins"]().pipe(
          Stream.runForEach((projects) =>
            Effect.sync(() => {
              latest = projects[0]?.plugins[0]?.methodDescriptions?.["vault.open"]
            }),
          ),
          Effect.forkScoped,
        )
        const current = Effect.sync(() => latest)
        yield* until(current, (text) => text === "Open the vault")
        writeVault("Empty the vault", "export const activate = (")
        yield* Effect.ignore(client["plugin.reload"]({ id: "vault" }))
        const afterFailure = yield* client["plugin.projectPlugins"]().pipe(
          Stream.take(1),
          Stream.runCollect,
        )
        writeVault("Lock the vault", opens)
        yield* client["plugin.reload"]({ id: "vault" })
        yield* until(current, (text) => text === "Lock the vault")
        return Array.from(afterFailure)[0]?.[0]?.plugins[0]?.methodDescriptions
      }).pipe(Effect.scoped),
    { trusted: [project] },
  )
  expect(shown).toEqual({ "vault.open": "Open the vault" })
})
