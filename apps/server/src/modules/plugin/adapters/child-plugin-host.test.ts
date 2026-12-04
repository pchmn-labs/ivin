import { Duration, Effect, Fiber, Layer, Stream } from "effect"
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { expect, test, vi } from "vitest"
import { NO_PERMISSIONS } from "../rules/permissions.ts"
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

const hostEntry = join(import.meta.dirname, "../../../plugin-host.ts")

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

const withHost = <A>(
  ivinHome: string,
  use: (services: {
    readonly halves: ServerHalves["Service"]
    readonly logOf: (id: string) => Effect.Effect<ReadonlyArray<string>>
    readonly reload: (folder: string) => Effect.Effect<void>
  }) => Effect.Effect<A>,
) =>
  Effect.runPromise(
    Effect.gen(function* () {
      const halves = yield* ServerHalves
      const plugins = yield* UserPlugins
      const reloads = yield* PluginReloads
      const fiber = yield* Effect.forkChild(
        runPluginHost({
          ...defaultPluginHostTimings,
          heartbeatEvery: Duration.millis(50),
          heartbeatTimeout: Duration.millis(500),
          restartDelay: Duration.millis(10),
        }),
      )
      const result = yield* use({
        halves,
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
          layerChildPluginHost(process.execPath, hostEntry),
        ),
      ),
      Effect.scoped,
    ),
  )

const until = (condition: Effect.Effect<boolean>) =>
  Effect.gen(function* () {
    while (!(yield* condition)) yield* Effect.sleep(Duration.millis(20))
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

test("a server half that loops forever in activate is disabled for blocking, and the others come back active", async () => {
  const ivinHome = home()
  writePlugin(ivinHome, "a-fine", `export const activate = () => {}`)
  writePlugin(ivinHome, "b-loops", `export const activate = () => { while (true) {} }`)
  writePlugin(ivinHome, "c-fine", `export const activate = () => {}`)
  const lines = await withHost(ivinHome, ({ halves, logOf }) =>
    Effect.gen(function* () {
      yield* until(Effect.map(logOf("b-loops"), (log) => log.length > 0))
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
      yield* until(Effect.map(halves.get("b-fine"), (state) => state === "active"))
      expect(yield* halves.get("a-quits")).toBe("disabled")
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
      yield* host.activate({ id: "stops", file: plugins.bundlePath(file) })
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
        callLimit,
      })
      const lines: string[] = []
      yield* Effect.forkScoped(
        host.logs.pipe(Stream.runForEach(({ line }) => Effect.sync(() => void lines.push(line)))),
      )
      yield* host.activate({ id, file: plugins.bundlePath(file) })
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

test("a command that never settles fails after the call limit, and the plugin stays active", async () => {
  const lines = await withActivated(
    "hangs",
    `export const activate = (ctx) => {
  ctx.commands.register("hang", () => new Promise(() => {}))
  ctx.commands.run("hang").catch((error) => console.log("failed: " + error.message))
  ctx.commands.register("ping", () => "pong")
}`,
    (host, lines) =>
      Effect.gen(function* () {
        yield* until(Effect.sync(() => lines.length > 0))
        yield* host.ping
        return lines
      }),
    Duration.millis(200),
  )
  expect(lines).toEqual([expect.stringContaining("failed: ")])
})

test("a process a server half started with ctx.exec is killed when the plugin is deactivated", async () => {
  const lines = await withActivated(
    "runs",
    `export const activate = (ctx) => {
  ctx.exec("sleep", ["30"]).then((result) => console.log("exited " + result.exitCode))
}`,
    (host, lines) =>
      Effect.gen(function* () {
        yield* Effect.sleep(Duration.millis(300))
        yield* host.deactivate("runs")
        yield* until(Effect.sync(() => lines.length > 0))
        return lines
      }),
  )
  expect(lines).toEqual(["exited null"])
})

test("an interval a server half set with ctx.setInterval stops when the plugin is deactivated", async () => {
  const afterDeactivate = await withActivated(
    "ticks",
    `export const activate = (ctx) => { ctx.setInterval(() => console.log("tick"), 10) }`,
    (host, lines) =>
      Effect.gen(function* () {
        yield* until(Effect.sync(() => lines.length > 1))
        yield* host.deactivate("ticks")
        yield* Effect.sleep(Duration.millis(50))
        const count = lines.length
        yield* Effect.sleep(Duration.millis(150))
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

// With the worker stuck, a ping goes unanswered and the host says who holds it.
const blockingCulprit = (
  server: string,
  dispatchBlocker: { kind: "command" | "poll"; payload: object } | null,
) =>
  withActivated("blocker", server, (host) =>
    Effect.gen(function* () {
      if (dispatchBlocker !== null) {
        yield* Effect.forkChild(
          host.dispatch({ id: "blocker", ...dispatchBlocker } as never).pipe(Effect.ignore),
        )
      }
      yield* Effect.sleep(Duration.millis(300))
      const answered = yield* host.ping.pipe(Effect.timeoutOption(Duration.millis(300)))
      return { answered: answered._tag === "Some", culprit: yield* host.culprit }
    }),
  )

test("a command that loops forever holds the worker, and the host names its plugin", async () => {
  const held = await blockingCulprit(
    `export const activate = (ctx) => { ctx.commands.register("spin", () => { while (true) {} }) }`,
    { kind: "command", payload: { command: "spin", args: null } },
  )
  expect(held).toEqual({ answered: false, culprit: "blocker" })
})

test("a poll that loops forever holds the worker, and the host names its plugin", async () => {
  const held = await blockingCulprit(
    `export const activate = (ctx) => { ctx.poll("spin", () => { while (true) {} }, { every: 1000 }) }`,
    { kind: "poll", payload: { key: "spin" } },
  )
  expect(held).toEqual({ answered: false, culprit: "blocker" })
})

test("a loop that starts after an await holds the worker, and the host names its plugin", async () => {
  const held = await blockingCulprit(
    `export const activate = () => { void (async () => { await new Promise((resolve) => setTimeout(resolve, 20)); while (true) {} })() }`,
    null,
  )
  expect(held).toEqual({ answered: false, culprit: "blocker" })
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
    `export const activate = (ctx) => { ctx.setInterval(() => { while (true) {} }, 300) }`,
  )
  const lines = await withHost(ivinHome, ({ halves, logOf }) =>
    Effect.gen(function* () {
      // The state is set just before the log line is written.
      yield* until(Effect.map(logOf("b-later"), (log) => log.length > 0))
      yield* until(Effect.map(halves.get("a-fine"), (state) => state === "active"))
      expect(yield* halves.get("b-later")).toBe("disabled")
      return yield* logOf("b-later")
    }),
  )
  expect(lines.join("\n")).toContain("Disabled for blocking")
})
