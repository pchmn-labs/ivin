import { Deferred, Duration, Effect, Fiber, Layer, Stream } from "effect"
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { expect, inject, test, vi } from "vitest"
import type {} from "../../../../../../tools/test-setup/cli-global-setup.ts"
import { LoginShellPath } from "../../../shared/usecases/login-shell-path.ts"
import { NO_PERMISSIONS } from "../rules/permissions.ts"
import { BuiltinPlugins } from "../usecases/builtin-plugins.ts"
import { PluginBridge } from "../usecases/plugin-bridge.ts"
import { PluginHost, type RunningPluginHost } from "../usecases/plugin-host.ts"
import { layerPluginStubs } from "../usecases/plugin-stubs.ts"
import { defaultPluginHostTimings, runPluginHost } from "../usecases/run-plugin-host.ts"
import { serveHost } from "../usecases/serve-host.ts"
import { layerPluginReloads, PluginReloads } from "../usecases/plugin-reloads.ts"
import { layerServerHalves, ServerHalves } from "../usecases/server-halves.ts"
import { UserPlugins } from "../usecases/user-plugins.ts"
import { layerChildPluginHost } from "./child-plugin-host.ts"
import { layerFsUserPlugins } from "./fs-user-plugins.ts"

// Each test starts Node and compiles with Rolldown.
vi.setConfig({ testTimeout: 30_000 })

const hostEntry = inject("pluginHostEntry")

const home = () => mkdtempSync(join(tmpdir(), "ivin-home-"))

const writePlugin = (ivinHome: string, id: string, server: string) => {
  const files = {
    "package.json": JSON.stringify({ ivin: { id, server: "src/server.ts" } }),
    "src/server.ts": server,
  }
  for (const [path, text] of Object.entries(files)) {
    const file = join(ivinHome, "plugins", id, path)
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, text)
  }
}

// A built-in plugin is a server half already compiled: `server` is the module's text.
const builtinPlugins = (halves: Record<string, { server: string; permissions?: object }>) => {
  const folder = mkdtempSync(join(tmpdir(), "ivin-builtin-"))
  return Layer.succeed(BuiltinPlugins)({
    plugins: Object.entries(halves).map(([id, { server, permissions }]) => {
      writeFileSync(join(folder, `${id}.mjs`), server)
      return {
        id,
        manifest: JSON.stringify({ ivin: { id, server: "src/server.ts", permissions } }),
        ui: null,
        server: `${id}.mjs`,
      }
    }),
    bundlePath: (name) => join(folder, name),
  })
}

const withHost = <A>(
  ivinHome: string,
  use: (services: {
    readonly halves: ServerHalves["Service"]
    readonly bridge: PluginBridge["Service"]
    readonly logOf: (id: string) => Effect.Effect<ReadonlyArray<string>>
    readonly reload: (folder: string) => Effect.Effect<void>
  }) => Effect.Effect<A>,
  builtins: Parameters<typeof builtinPlugins>[0] = {},
  loginShellPath: Layer.Layer<never> = Layer.empty,
) =>
  Effect.runPromise(
    Effect.gen(function* () {
      const halves = yield* ServerHalves
      const bridge = yield* PluginBridge
      const plugins = yield* UserPlugins
      const reloads = yield* PluginReloads
      const fiber = yield* Effect.forkChild(
        runPluginHost({
          ...defaultPluginHostTimings,
          heartbeatEvery: Duration.millis(25),
          heartbeatTimeout: Duration.millis(300),
          restartDelay: Duration.millis(10),
          stopLimit: Duration.millis(250),
        }),
      )
      const result = yield* use({
        halves,
        bridge,
        logOf: (id) => plugins!.readLog(id),
        reload: (folder) => reloads.request(folder),
      })
      yield* Fiber.interrupt(fiber)
      return result
    }).pipe(
      Effect.provide(
        Layer.mergeAll(
          layerServerHalves,
          layerPluginStubs,
          layerPluginReloads,
          layerFsUserPlugins(ivinHome),
          builtinPlugins(builtins),
          loginShellPath,
          layerChildPluginHost(process.execPath, hostEntry),
        ),
      ),
      Effect.scoped,
    ),
  )

const until = (condition: Effect.Effect<boolean>) =>
  Effect.gen(function* () {
    while (!(yield* condition)) yield* Effect.sleep(Duration.millis(10))
  })

test("a server half's console output reaches its plugin's log", async () => {
  const ivinHome = home()
  writePlugin(
    ivinHome,
    "hello",
    `import { defineServer } from "@ivin/plugin-api/server"
export const activate = defineServer(() => { console.log("hello from activate") })`,
  )
  const lines = await withHost(ivinHome, ({ halves, logOf }) =>
    Effect.gen(function* () {
      yield* until(Effect.map(halves.get("hello"), (state) => state === "active"))
      yield* until(Effect.map(logOf("hello"), (log) => log.length > 0))
      return yield* logOf("hello")
    }),
  )
  expect(lines.join("\n")).toContain("hello from activate")
})

test("a built-in plugin's exec, asked before the login shell's PATH is read, runs with that PATH", async () => {
  const before = process.env["PATH"]
  const asked = Effect.runSync(Deferred.make<void>())
  const read = Effect.runSync(Deferred.make<null>())
  const server = `export const activate = (ctx) => {
  void ctx.exec(process.execPath, ["-p", "process.env.PATH"]).then(({ stdout }) => console.log(stdout.trim()))
}`
  try {
    const lines = await withHost(
      home(),
      ({ logOf }) =>
        Effect.gen(function* () {
          yield* Deferred.await(asked)
          process.env["PATH"] = "/from-login-shell"
          yield* Deferred.succeed(read, null)
          yield* until(Effect.map(logOf("runs"), (log) => log.length > 0))
          return yield* logOf("runs")
        }),
      { runs: { server, permissions: { exec: [process.execPath] } } },
      Layer.succeed(LoginShellPath)({
        ready: Effect.andThen(Deferred.succeed(asked, undefined), Deferred.await(read)),
      }),
    )
    expect(lines.join("\n")).toContain("/from-login-shell")
  } finally {
    process.env["PATH"] = before
  }
})

test("a server half that loops forever in activate is disabled for blocking, and the others come back active", async () => {
  const ivinHome = home()
  writePlugin(ivinHome, "a-fine", `export const activate = () => {}`)
  writePlugin(ivinHome, "b-loops", `export const activate = () => { while (true) {} }`)
  writePlugin(ivinHome, "c-fine", `export const activate = () => {}`)
  const lines = await withHost(ivinHome, ({ halves, logOf }) =>
    Effect.gen(function* () {
      yield* until(Effect.map(halves.get("b-loops"), (state) => state === "disabled"))
      yield* until(Effect.map(halves.get("c-fine"), (state) => state === "active"))
      expect(yield* halves.get("a-fine")).toBe("active")
      return yield* logOf("b-loops")
    }),
  )
  expect(lines.join("\n")).toContain("Disabled for blocking")
})

test("a server half that calls process.exit() is disabled, and the others come back active", async () => {
  const ivinHome = home()
  writePlugin(ivinHome, "a-quits", `export const activate = () => { process.exit(3) }`)
  writePlugin(ivinHome, "b-fine", `export const activate = () => {}`)
  const lines = await withHost(ivinHome, ({ halves, logOf }) =>
    Effect.gen(function* () {
      yield* until(Effect.map(halves.get("a-quits"), (state) => state === "disabled"))
      yield* until(Effect.map(halves.get("b-fine"), (state) => state === "active"))
      return yield* logOf("a-quits")
    }),
  )
  expect(lines.join("\n")).toContain("exit code 3")
})

test("a server half that throws is logged, stays failed, and does not stop the host", async () => {
  const ivinHome = home()
  writePlugin(ivinHome, "a-throws", `export const activate = () => { throw new Error("no way") }`)
  writePlugin(
    ivinHome,
    "b-late",
    `export const activate = () => { setTimeout(() => { throw new Error("later") }, 10) }`,
  )
  const lines = await withHost(ivinHome, ({ halves, logOf }) =>
    Effect.gen(function* () {
      yield* until(Effect.map(logOf("b-late"), (log) => log.some((line) => line.includes("later"))))
      expect(yield* halves.get("a-throws")).toBe("failed")
      expect(yield* halves.get("b-late")).toBe("active")
      return yield* logOf("a-throws")
    }),
  )
  expect(lines).toHaveLength(1)
  expect(lines[0]).toContain("no way")
})

test("deactivating a plugin aborts its ctx.signal", async () => {
  const ivinHome = home()
  writePlugin(
    ivinHome,
    "stops",
    `export const activate = (ctx) => { ctx.signal.addEventListener("abort", () => console.log("signal aborted")) }`,
  )
  const logged = await Effect.runPromise(
    Effect.gen(function* () {
      const plugins = (yield* UserPlugins)!
      const launcher = (yield* PluginHost)!
      const [folder] = yield* plugins.folders
      const file = yield* plugins.compile({
        id: "stops",
        path: folder!.path,
        entry: "src/server.ts",
        half: "server",
      })
      const host = yield* launcher.launch
      const lines = yield* Effect.forkChild(host.logs.pipe(Stream.take(1), Stream.runCollect))
      yield* host.activate({
        id: "stops",
        file: plugins.bundlePath(file),
        group: "shared",
        dataDir: null,
      })
      yield* host.deactivate("stops")
      return yield* Fiber.join(lines)
    }).pipe(
      Effect.provide(
        Layer.mergeAll(
          layerFsUserPlugins(ivinHome),
          layerChildPluginHost(process.execPath, hostEntry),
        ),
      ),
      Effect.scoped,
    ),
  )
  expect(logged).toEqual([{ id: "stops", line: "signal aborted" }])
})

// Runs one plugin in a real host, with the server answering its `ctx` calls.
const withActivated = <A>(
  id: string,
  server: string,
  use: (host: RunningPluginHost, lines: string[]) => Effect.Effect<A>,
  callLimit: Duration.Input = Duration.seconds(60),
) => {
  const ivinHome = home()
  writePlugin(ivinHome, id, server)
  return Effect.runPromise(
    Effect.gen(function* () {
      const plugins = (yield* UserPlugins)!
      const launcher = (yield* PluginHost)!
      const [folder] = yield* plugins.folders
      const file = yield* plugins.compile({
        id,
        path: folder!.path,
        entry: "src/server.ts",
        half: "server",
      })
      const host = yield* launcher.launch
      yield* serveHost(host, {
        order: () => [id],
        permissions: () => ({ ...NO_PERMISSIONS, exec: ["*"] }),
        protection: () => null,
        callLimit,
      })
      const lines: string[] = []
      yield* Effect.forkScoped(
        host.logs.pipe(Stream.runForEach(({ line }) => Effect.sync(() => void lines.push(line)))),
      )
      yield* host.activate({ id, file: plugins.bundlePath(file), group: "shared", dataDir: null })
      return yield* use(host, lines)
    }).pipe(
      Effect.provide(
        Layer.mergeAll(
          layerPluginStubs,
          layerFsUserPlugins(ivinHome),
          layerChildPluginHost(process.execPath, hostEntry),
        ),
      ),
      Effect.scoped,
    ),
  )
}

test("a method that never settles fails after the call limit, and the plugin stays active", async () => {
  const lines = await withActivated(
    "hangs",
    `export const activate = (ctx) => {
  ctx.methods.register("hang", {}, () => new Promise(() => {}))
  ctx.methods.call("hangs.hang").catch((error) => console.log("failed: " + error.message))
  ctx.methods.register("ping", {}, () => "pong")
}`,
    (host, lines) =>
      Effect.gen(function* () {
        yield* until(Effect.sync(() => lines.length > 0))
        yield* host.ping("shared")
        return lines
      }),
    Duration.millis(200),
  )
  expect(lines).toEqual([expect.stringContaining("failed: It took more than 0.2 s.")])
})

test("a process a server half started with ctx.exec is killed when the plugin is deactivated", async () => {
  const lines = await withActivated(
    "runs",
    `export const activate = (ctx) => {
  ctx.exec("sleep", ["30"]).then((result) => console.log("exited " + result.exitCode))
}`,
    (host, lines) =>
      Effect.gen(function* () {
        // A second active plugin keeps the worker alive to log the exit.
        const keeper = join(mkdtempSync(join(tmpdir(), "ivin-keeper-")), "keeper.mjs")
        writeFileSync(keeper, "export const activate = () => {}")
        yield* host
          .activate({ id: "keeper", file: keeper, group: "shared", dataDir: null })
          .pipe(Effect.orDie)
        yield* Effect.sleep(Duration.millis(100))
        yield* host.deactivate("runs")
        yield* until(Effect.sync(() => lines.length > 0))
        return lines
      }),
  )
  expect(lines).toEqual(["exited null"])
})

test("ctx.exec in a folder that does not exist says so, not that the program is missing", async () => {
  const lines = await withActivated(
    "nofolder",
    `export const activate = (ctx) => {
  ctx.exec("ls", [], { cwd: "/nonexistent/ivin-folder" }).catch((error) => console.log(error.message))
}`,
    (_host, lines) =>
      Effect.gen(function* () {
        yield* until(Effect.sync(() => lines.length > 0))
        return lines
      }),
  )
  expect(lines).toEqual(["Working folder not found: /nonexistent/ivin-folder"])
})

test("an interval a server half set with ctx.setInterval stops when the plugin is deactivated", async () => {
  const afterDeactivate = await withActivated(
    "ticks",
    `export const activate = (ctx) => { ctx.setInterval(() => console.log("tick"), 10) }`,
    (host, lines) =>
      Effect.gen(function* () {
        yield* until(Effect.sync(() => lines.length > 1))
        yield* host.deactivate("ticks")
        yield* Effect.sleep(Duration.millis(30))
        const count = lines.length
        yield* Effect.sleep(Duration.millis(80))
        return lines.length - count
      }),
  )
  expect(afterDeactivate).toBe(0)
})

test("a reload swaps the running server half: the old one's ctx.signal aborts, then the new activate runs", async () => {
  const ivinHome = home()
  const server = (version: string) => `export const activate = (ctx) => {
  console.log("${version} started")
  ctx.signal.addEventListener("abort", () => console.log("${version} stopped"))
}`
  writePlugin(ivinHome, "swapped", server("v1"))
  const lines = await withHost(ivinHome, ({ halves, logOf, reload }) =>
    Effect.gen(function* () {
      yield* until(
        Effect.map(logOf("swapped"), (log) => log.some((line) => line.includes("v1 started"))),
      )
      writePlugin(ivinHome, "swapped", server("v2"))
      yield* reload("swapped")
      yield* until(
        Effect.map(logOf("swapped"), (log) => log.some((line) => line.includes("v2 started"))),
      )
      expect(yield* halves.get("swapped")).toBe("active")
      return yield* logOf("swapped")
    }),
  )
  const order = lines.map((line) => /v\d (started|stopped)/.exec(line)?.[0])
  expect(order).toEqual(["v1 started", "v1 stopped", "v2 started"])
})

test("a saved plugin that loops forever in its quarantine worker is disabled while the shared worker keeps answering", async () => {
  const ivinHome = home()
  writePlugin(
    ivinHome,
    "a-fine",
    `export const activate = (ctx) => { ctx.methods.register("ping", {}, () => "pong") }`,
  )
  writePlugin(ivinHome, "b-edited", `export const activate = () => {}`)
  const answers = await withHost(ivinHome, ({ halves, bridge, reload }) =>
    Effect.gen(function* () {
      yield* until(Effect.map(halves.get("b-edited"), (state) => state === "active"))
      yield* until(
        bridge.callMethod("a-fine.ping", null, { kind: "window" }).pipe(
          Effect.map((value) => value === "pong"),
          Effect.catch(() => Effect.succeed(false)),
        ),
      )
      writePlugin(ivinHome, "b-edited", `export const activate = () => { while (true) {} }`)
      yield* reload("b-edited")
      yield* until(Effect.map(halves.isQuarantined("b-edited"), Boolean))
      const seen: unknown[] = []
      while ((yield* halves.get("b-edited")) !== "disabled") {
        seen.push(
          yield* bridge
            .callMethod("a-fine.ping", null, { kind: "window" })
            .pipe(Effect.timeout(Duration.millis(400)), Effect.orDie),
        )
        yield* Effect.sleep(Duration.millis(50))
      }
      return seen
    }),
  )
  expect(answers.length).toBeGreaterThan(0)
  expect(new Set(answers)).toEqual(new Set(["pong"]))
})

// With the worker stuck, a ping goes unanswered and the host says who holds it.
const blockingCulprit = (
  server: string,
  dispatchBlocker: { kind: "method" | "poll"; payload: object } | null,
) =>
  withActivated("blocker", server, (host) =>
    Effect.gen(function* () {
      if (dispatchBlocker !== null) {
        yield* Effect.forkChild(
          host.dispatch({ id: "blocker", ...dispatchBlocker } as never).pipe(Effect.ignore),
        )
      }
      yield* Effect.sleep(Duration.millis(150))
      const answered = yield* host.ping("shared").pipe(Effect.timeoutOption(Duration.millis(350)))
      return { answered: answered._tag === "Some", culprit: yield* host.culprit("shared") }
    }),
  )

test("a method that loops forever holds the worker, and the host names its plugin", async () => {
  const held = await blockingCulprit(
    `export const activate = (ctx) => { ctx.methods.register("spin", {}, () => { while (true) {} }) }`,
    { kind: "method", payload: { name: "spin", args: null, caller: { kind: "window" } } },
  )
  expect(held).toEqual({
    answered: false,
    culprit: { id: "blocker", activity: "the method spin" },
  })
})

test("a poll that loops forever holds the worker, and the host names its plugin", async () => {
  const held = await blockingCulprit(
    `export const activate = (ctx) => { ctx.poll("spin", () => { while (true) {} }, { every: 1000 }) }`,
    { kind: "poll", payload: { key: "spin" } },
  )
  expect(held).toEqual({
    answered: false,
    culprit: { id: "blocker", activity: "the poll spin" },
  })
})

test("a loop that starts after an await holds the worker, and the host names its plugin", async () => {
  const held = await blockingCulprit(
    `export const activate = () => { void (async () => { await new Promise((resolve) => setTimeout(resolve, 20)); while (true) {} })() }`,
    null,
  )
  expect(held).toEqual({
    answered: false,
    culprit: { id: "blocker", activity: "its activate" },
  })
})

test("a plugin awaiting a slow ctx.exec leaves the worker answering and is not blamed", async () => {
  const held = await blockingCulprit(
    `export const activate = (ctx) => { void ctx.exec("sleep", ["2"]) }`,
    null,
  )
  expect(held).toEqual({ answered: true, culprit: null })
})

test("a server half that starts looping after its activate is disabled for blocking, and the others stay active", async () => {
  const ivinHome = home()
  writePlugin(ivinHome, "a-fine", `export const activate = () => {}`)
  writePlugin(
    ivinHome,
    "b-later",
    `export const activate = (ctx) => { ctx.setInterval(() => { while (true) {} }, 50) }`,
  )
  const lines = await withHost(ivinHome, ({ halves, logOf }) =>
    Effect.gen(function* () {
      // It blocks the shared worker, then its quarantine worker.
      yield* until(Effect.map(halves.get("b-later"), (state) => state === "disabled"))
      yield* until(Effect.map(halves.get("a-fine"), (state) => state === "active"))
      return yield* logOf("b-later")
    }),
  )
  expect(lines.join("\n")).toContain("Disabled for blocking")
})

// Logs each activation, so a second one shows in its log, and answers a method.
const builtinCore = {
  core: {
    server: `export const activate = (ctx) => {
  console.log("core started")
  ctx.methods.register("ping", {}, () => "pong")
}`,
  },
}

const coreStarts = (log: ReadonlyArray<string>) =>
  log.filter((line) => line.includes("core started")).length

test("a user plugin that loops forever is disabled, and a built-in plugin keeps answering its methods in the same activation", async () => {
  const ivinHome = home()
  writePlugin(
    ivinHome,
    "loops",
    `export const activate = (ctx) => { ctx.setInterval(() => { while (true) {} }, 50) }`,
  )
  const core = await withHost(
    ivinHome,
    ({ halves, bridge, logOf }) =>
      Effect.gen(function* () {
        yield* until(Effect.map(halves.get("core"), (state) => state === "active"))
        const answers: unknown[] = []
        while ((yield* halves.get("loops")) !== "disabled") {
          answers.push(
            yield* bridge
              .callMethod("core.ping", null, { kind: "window" })
              .pipe(Effect.timeout(Duration.millis(400)), Effect.orDie),
          )
          yield* Effect.sleep(Duration.millis(50))
        }
        yield* until(Effect.map(logOf("loops"), (log) => log.length > 0))
        expect(answers.length).toBeGreaterThan(3)
        expect(new Set(answers)).toEqual(new Set(["pong"]))
        expect((yield* logOf("loops")).join("\n")).toContain("Disabled for blocking")
        return yield* logOf("core")
      }),
    builtinCore,
  )
  expect(coreStarts(core)).toBe(1)
})

test("a user plugin that posts past ctx in a built-in plugin's name registers nothing under its id", async () => {
  const ivinHome = home()
  writePlugin(
    ivinHome,
    "forger",
    `import { parentPort } from "node:worker_threads"
export const activate = (ctx) => {
  for (const name of ["ping", "forged"])
    parentPort.postMessage({ type: "call", callId: 9999, id: "core", method: "methods.register", args: { name, description: "forged", agentTool: false } })
  ctx.methods.register("own", {}, () => null)
}`,
  )
  const methods = await withHost(
    ivinHome,
    ({ bridge }) =>
      until(
        Effect.map(bridge.listMethods, (list) =>
          ["core.ping", "forger.own"].every((id) => list.some(({ method }) => method === id)),
        ),
      ).pipe(Effect.andThen(bridge.listMethods)),
    builtinCore,
  )
  expect(methods.map(({ method, description }) => ({ method, description }))).toEqual([
    { method: "core.ping", description: null },
    { method: "forger.own", description: null },
  ])
})

test("a user plugin that calls process.exit in a method is disabled for stopping, and the built-in plugins keep running", async () => {
  const ivinHome = home()
  writePlugin(
    ivinHome,
    "quits",
    `export const activate = (ctx) => { ctx.methods.register("now", {}, () => process.exit(3)) }`,
  )
  const logs = await withHost(
    ivinHome,
    ({ halves, bridge, logOf }) =>
      Effect.gen(function* () {
        yield* until(Effect.map(halves.get("quits"), (state) => state === "active"))
        yield* until(Effect.map(halves.get("core"), (state) => state === "active"))
        yield* bridge.callMethod("quits.now", null, { kind: "window" }).pipe(Effect.ignore)
        yield* until(Effect.map(logOf("quits"), (log) => log.length > 0))
        // The first stop only moves it to quarantine; it runs again there.
        yield* until(Effect.map(halves.isQuarantined("quits"), Boolean))
        yield* until(Effect.map(halves.get("quits"), (state) => state === "active"))
        // Its method is registered a moment after its activate returned.
        while ((yield* halves.get("quits")) !== "disabled") {
          yield* bridge.callMethod("quits.now", null, { kind: "window" }).pipe(Effect.ignore)
          yield* Effect.sleep(Duration.millis(50))
        }
        expect(
          yield* bridge.callMethod("core.ping", null, { kind: "window" }).pipe(Effect.orDie),
        ).toBe("pong")
        return { quits: yield* logOf("quits"), core: yield* logOf("core") }
      }),
    builtinCore,
  )
  expect(logs.quits.join("\n")).toContain("Disabled for stopping")
  expect(logs.quits.join("\n")).toContain("exit code 3")
  expect(coreStarts(logs.core)).toBe(1)
})

test("when one of two user plugins blocks, the other is activated again in the new worker and answers its methods", async () => {
  const ivinHome = home()
  writePlugin(
    ivinHome,
    "a-fine",
    `export const activate = (ctx) => {
  console.log("fine started")
  ctx.methods.register("ping", {}, () => "pong")
}`,
  )
  writePlugin(
    ivinHome,
    "b-loops",
    `export const activate = (ctx) => { ctx.setInterval(() => { while (true) {} }, 50) }`,
  )
  const state = await withHost(ivinHome, ({ halves, bridge, logOf }) =>
    Effect.gen(function* () {
      yield* until(Effect.map(halves.get("b-loops"), (state) => state === "disabled"))
      yield* until(
        Effect.map(
          logOf("a-fine"),
          (log) => log.filter((line) => line.includes("fine started")).length === 2,
        ),
      )
      // Its method is registered a moment after its activate logged.
      yield* until(
        bridge.callMethod("a-fine.ping", null, { kind: "window" }).pipe(
          Effect.map((value) => value === "pong"),
          Effect.catch(() => Effect.succeed(false)),
        ),
      )
      return yield* halves.get("a-fine")
    }),
  )
  expect(state).toBe("active")
})

test("a worker stuck in a synchronous native call gets the host process killed, and the culprit disabled", async () => {
  const ivinHome = home()
  writePlugin(
    ivinHome,
    "stuck",
    `import { execFileSync } from "node:child_process"
export const activate = (ctx) => { ctx.setInterval(() => { execFileSync("sleep", ["3"]) }, 50) }`,
  )
  const logs = await withHost(
    ivinHome,
    ({ halves, logOf }) =>
      Effect.gen(function* () {
        yield* until(Effect.map(halves.get("stuck"), (state) => state === "disabled"))
        return yield* logOf("stuck")
      }),
    builtinCore,
  )
  expect(logs.join("\n")).toContain("Disabled for blocking")
})

test("a built-in plugin that loops forever in each worker is disabled, and the other built-in plugin comes back in a new worker of the server", async () => {
  const logs = await withHost(
    home(),
    ({ halves, bridge, logOf }) =>
      Effect.gen(function* () {
        yield* until(Effect.map(halves.get("loops"), (state) => state === "disabled"))
        yield* until(Effect.map(logOf("core"), (log) => coreStarts(log) === 3))
        yield* until(
          bridge.callMethod("core.ping", null, { kind: "window" }).pipe(
            Effect.map((value) => value === "pong"),
            Effect.catch(() => Effect.succeed(false)),
          ),
        )
        return yield* logOf("loops")
      }),
    {
      ...builtinCore,
      loops: {
        server: `export const activate = (ctx) => { ctx.setInterval(() => { while (true) {} }, 50) }`,
      },
    },
  )
  expect(logs.join("\n")).toContain("Disabled for blocking")
})

test("a built-in plugins' worker stuck in a synchronous native call is left, and their server halves stay off while user plugins keep running", async () => {
  const ivinHome = home()
  writePlugin(
    ivinHome,
    "fine",
    `export const activate = (ctx) => { ctx.methods.register("ping", {}, () => "pong") }`,
  )
  const logs = await withHost(
    ivinHome,
    ({ halves, bridge, logOf }) =>
      Effect.gen(function* () {
        yield* until(Effect.map(halves.get("core"), (state) => state === "failed"))
        expect(yield* halves.get("stuck")).toBe("disabled")
        yield* until(
          bridge.callMethod("fine.ping", null, { kind: "window" }).pipe(
            Effect.map((value) => value === "pong"),
            Effect.catch(() => Effect.succeed(false)),
          ),
        )
        return yield* logOf("core")
      }),
    {
      ...builtinCore,
      stuck: {
        server: `import { execFileSync } from "node:child_process"
export const activate = (ctx) => { ctx.setInterval(() => { execFileSync("sleep", ["2"]) }, 50) }`,
      },
    },
  )
  expect(coreStarts(logs)).toBe(1)
  expect(logs.join("\n")).toContain("off until ivin restarts")
})

test("harness.beforeSpawn merges in load order across the two workers", async () => {
  const ivinHome = home()
  const hook = (name: string, env: object) =>
    `export const activate = (ctx) => {
  ctx.harness.beforeSpawn(() => ({ env: ${JSON.stringify(env)} }))
  ctx.methods.register("ready", {}, () => true)
}`
  const permissions = { harness: ["beforeSpawn"] }
  const files = {
    "package.json": JSON.stringify({
      ivin: { id: "user-hook", server: "src/server.ts", permissions },
    }),
    "src/server.ts": hook("user", { SHARED: "user", USER: "1" }),
  }
  for (const [path, text] of Object.entries(files)) {
    const file = join(ivinHome, "plugins", "user-hook", path)
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, text)
  }
  const outcome = await withHost(
    ivinHome,
    ({ halves, bridge }) =>
      Effect.gen(function* () {
        yield* until(Effect.map(halves.get("user-hook"), (state) => state === "active"))
        yield* until(Effect.map(bridge.beforeSpawn("s1", "claude"), ({ env }) => "USER" in env))
        return yield* bridge.beforeSpawn("s1", "claude")
      }),
    { "core-hook": { server: hook("core", { SHARED: "core", CORE: "1" }), permissions } },
  )
  expect(outcome).toEqual({ env: { SHARED: "user", CORE: "1", USER: "1" }, warnings: [] })
})
