import {
  PluginActivateFailed,
  type HostCulprit,
  type HostGroupStopped,
  type HostLog,
  type PluginGroup,
} from "@ivin/contracts/plugin"
import { Deferred, Duration, Effect, Fiber, Layer, Queue, Stream } from "effect"
import { expect, test } from "vitest"
import { BuiltinPlugins } from "./builtin-plugins.ts"
import { PluginSwitches, type PluginSwitchesService } from "./plugin-switches.ts"
import { PluginHost, PluginHostNotStarted, type RunningPluginHost } from "./plugin-host.ts"
import { layerPluginStubs } from "./plugin-stubs.ts"
import { runPluginHost } from "./run-plugin-host.ts"
import { builtinKey, layerPluginReloads, PluginReloads } from "./plugin-reloads.ts"
import { layerServerHalves, ServerHalves } from "./server-halves.ts"
import { PluginNotCompiled, UserPlugins, type UserPluginsService } from "./user-plugins.ts"

const timings = {
  heartbeatEvery: Duration.millis(5),
  heartbeatTimeout: Duration.millis(40),
  restartDelay: Duration.millis(5),
  maxRestartDelay: Duration.millis(40),
  stableAfter: Duration.seconds(60),
  activateLimit: Duration.millis(60),
  stopLimit: Duration.millis(40),
  callLimit: Duration.seconds(60),
  maxReloads: 50,
  quarantineFor: Duration.seconds(60),
  secondBlockWithin: Duration.seconds(60),
}

type Behaviour =
  | "hangs"
  | "ok"
  | "blocks"
  | "blocks-in-shared"
  | "blocks-later"
  | "blocks-once"
  | "blocks-unknown"
  | "blocks-unstoppable"
  | "exits"
  | "throws"

// Each plugin's server half behaves as its id says. `launches` holds one list of active plugins per worker started.
const setup = (behaviours: Record<string, Behaviour>, builtins: Record<string, Behaviour> = {}) => {
  const all = { ...builtins, ...behaviours }
  const events: string[] = []
  const logs: string[] = []
  const launches: string[][] = []
  const launchTimes: number[] = []
  const workerGroups: PluginGroup[] = []
  const pings: PluginGroup[] = []
  // `launched` and `closed` count host processes; `inServer` the server's own workers.
  const hosts = {
    startDelay: 0,
    failedStarts: 0,
    launched: 0,
    closed: 0,
    inServer: 0,
    exits: [] as Deferred.Deferred<{ reason: string }>[],
  }
  const versions: Record<string, number> = {}
  const failing = new Set<string>()
  const blockedOnce = new Set<string>()
  const folders = Object.keys(behaviours).map((name) => ({
    name,
    path: `/plugins/${name}`,
    manifest: JSON.stringify({ ivin: { id: name, server: "src/server.ts" } }),
  }))
  const builtinPlugins = {
    plugins: Object.keys(builtins).map((id) => ({
      id,
      manifest: JSON.stringify({ ivin: { id, server: "src/server.ts" } }),
      ui: null,
      server: `${id}.mjs`,
    })),
    bundlePath: (name: string) => `/builtin/${name}`,
  }
  const userPlugins: UserPluginsService = {
    folders: Effect.sync(() => [...folders]),
    compile: ({ id }) =>
      failing.has(id)
        ? Effect.fail(new PluginNotCompiled({ reason: "Could not compile src/server.ts" }))
        : Effect.succeed(`${id}-${versions[id] ?? 1}.mjs`),
    bundlePath: (name) => `/cache/${name}`,
    root: "/plugins",
    dataFolder: (id) => `/data/${id}`,
    removeData: () => Effect.void,
    lock: () => Effect.void,
    changes: Stream.empty,
    foldersIn: () => Effect.succeed([]),
    projectChanges: () => Stream.empty,
    readTree: () => Effect.succeed(null),
    keepTrusted: () => Effect.succeed(""),
    trustedFolder: () => Effect.succeed(null),
    check: () => Effect.succeed([]),
    create: () => Effect.succeed(""),
    appendLog: (id, line) => Effect.sync(() => void logs.push(`${id}: ${line}`)),
    readLog: () => Effect.succeed([]),
    readStyle: () => Effect.succeed(""),
    apiFiles: Effect.succeed(null),
    readText: () => Effect.succeed(null),
    readSources: () => Effect.succeed([]),
  }
  const makeHost = Effect.gen(function* () {
    const exited = yield* Deferred.make<{ reason: string }>()
    hosts.exits.push(exited)
    const out = yield* Queue.unbounded<HostLog>()
    const stops = yield* Queue.unbounded<HostGroupStopped>()
    const workers = new Map<
      PluginGroup,
      { active: string[]; blocked: boolean; culprit: HostCulprit | null; stoppable: boolean }
    >()
    const culpritOf = (id: string) => ({ id, activity: "the poll status" })
    const workerOf = (group: PluginGroup) => {
      const running = workers.get(group)
      if (running !== undefined) return running
      const started = { active: [], blocked: false, culprit: null, stoppable: true }
      workers.set(group, started)
      launches.push(started.active)
      launchTimes.push(Date.now())
      workerGroups.push(group)
      return started
    }
    const host: RunningPluginHost = {
      activate: ({ id, file, group }) =>
        Effect.gen(function* () {
          events.push(`activate ${file}`)
          const worker = workerOf(group)
          const behaviour = all[id]
          if (
            behaviour === "blocks" ||
            behaviour === "blocks-unstoppable" ||
            (behaviour === "blocks-in-shared" && group === "shared") ||
            (behaviour === "blocks-once" && !blockedOnce.has(id))
          ) {
            blockedOnce.add(id)
            worker.blocked = true
            worker.culprit = culpritOf(id)
            worker.stoppable = behaviour !== "blocks-unstoppable"
            return yield* Effect.never
          }
          if (behaviour === "hangs") return yield* Effect.never
          if (behaviour === "exits") {
            workers.delete(group)
            yield* Queue.offer(stops, {
              group,
              culprit: culpritOf(id),
              reason: "exited with code 1",
            })
            return yield* Effect.never
          }
          if (behaviour === "throws") return yield* new PluginActivateFailed({ reason: "boom" })
          worker.active.push(id)
          // Blocks once activated: the worker is stuck in a later call of this plugin, or in code no plugin owns.
          if (behaviour === "blocks-later")
            setTimeout(() => ((worker.blocked = true), (worker.culprit = culpritOf(id))), 5)
          if (behaviour === "blocks-unknown") setTimeout(() => (worker.blocked = true), 5)
          yield* Queue.offer(out, { id, line: "activated" })
        }),
      deactivate: (id) => Effect.sync(() => void events.push(`deactivate ${id}`)),
      ping: (group) =>
        Effect.suspend(() => {
          pings.push(group)
          return workers.get(group)?.blocked ? Effect.never : Effect.void
        }),
      logs: Stream.fromQueue(out),
      calls: Stream.empty,
      reply: () => Effect.void,
      dispatch: () => Effect.succeed(null),
      culprit: (group) => Effect.sync(() => workers.get(group)?.culprit ?? null),
      restartGroup: (group) =>
        Effect.suspend(() => {
          events.push(`restart ${group}`)
          if (workers.get(group)?.stoppable === false) return Effect.never
          workers.delete(group)
          return Effect.void
        }),
      stopped: Stream.fromQueue(stops),
      exited: Deferred.await(exited),
    }
    return host
  })
  const launcher = {
    launch: Effect.gen(function* () {
      yield* Effect.sleep(Duration.millis(hosts.startDelay))
      if (hosts.failedStarts > 0) {
        hosts.failedStarts--
        return yield* new PluginHostNotStarted({ reason: "it did not start" })
      }
      hosts.launched++
      yield* Effect.addFinalizer(() => Effect.sync(() => void hosts.closed++))
      return yield* makeHost
    }),
    launchInServer: Effect.gen(function* () {
      hosts.inServer++
      return yield* makeHost
    }),
  }
  const persisted = new Set<string>()
  const switches: PluginSwitchesService = {
    safe: false,
    disabled: Effect.sync(() => new Set(persisted)),
    setEnabled: (id, enabled) =>
      Effect.sync(() => void (enabled ? persisted.delete(id) : persisted.add(id))),
    picks: Effect.succeed(new Map()),
    setPick: () => Effect.void,
  }
  return {
    persisted,
    switches,
    events,
    versions,
    failing,
    folders,
    logs,
    launches,
    launchTimes,
    workerGroups,
    pings,
    hosts,
    builtinPlugins,
    userPlugins,
    launcher,
  }
}

const run = <A>(
  fixture: ReturnType<typeof setup>,
  use: (halves: ServerHalves["Service"], reloads: PluginReloads["Service"]) => Effect.Effect<A>,
  hostTimings = timings,
) =>
  Effect.runPromise(
    Effect.gen(function* () {
      const halves = yield* ServerHalves
      const reloads = yield* PluginReloads
      const fiber = yield* Effect.forkChild(runPluginHost(hostTimings))
      // The runner subscribes as it starts.
      yield* Effect.sleep(Duration.millis(10))
      const result = yield* use(halves, reloads)
      yield* Fiber.interrupt(fiber)
      return result
    }).pipe(
      Effect.provide(
        Layer.mergeAll(
          layerServerHalves,
          layerPluginStubs,
          layerPluginReloads,
          Layer.succeed(UserPlugins)(fixture.userPlugins),
          Layer.succeed(BuiltinPlugins)(fixture.builtinPlugins),
          Layer.succeed(PluginHost)(fixture.launcher),
          Layer.succeed(PluginSwitches)(fixture.switches),
        ),
      ),
      Effect.scoped,
    ),
  )

const untilState = (halves: ServerHalves["Service"], id: string, state: string) =>
  Effect.gen(function* () {
    while ((yield* halves.get(id)) !== state) yield* Effect.sleep(Duration.millis(2))
  })

const until = (condition: () => boolean) =>
  Effect.gen(function* () {
    while (!condition()) yield* Effect.sleep(Duration.millis(2))
  })

test("each server half is activated and its console output goes to its log", async () => {
  const fixture = setup({ a: "ok", b: "ok" })
  await run(fixture, (halves) =>
    Effect.gen(function* () {
      yield* until(() => fixture.logs.length >= 2)
      expect(yield* halves.get("a")).toBe("active")
      expect(yield* halves.get("b")).toBe("active")
    }),
  )
  expect(fixture.logs.map((line) => line.replace(/ [\d\-T:.Z]+ /, " "))).toEqual(
    expect.arrayContaining([expect.stringContaining("a: "), expect.stringContaining("b: ")]),
  )
})

test("a half whose activate fails is marked failed and logged once, and the others stay active", async () => {
  const fixture = setup({ bad: "throws", good: "ok" })
  await run(fixture, (halves) =>
    Effect.gen(function* () {
      yield* until(() => fixture.launches[0]?.includes("good") === true)
      expect(yield* halves.get("bad")).toBe("failed")
      expect(yield* halves.get("good")).toBe("active")
    }),
  )
  expect(fixture.logs.filter((line) => line.startsWith("bad:"))).toHaveLength(1)
  expect(fixture.launches).toHaveLength(1)
})

test("a half that blocks its worker is disabled, and the worker is replaced with the others active", async () => {
  const fixture = setup({ first: "ok", loops: "blocks", last: "ok" })
  await run(fixture, (halves) =>
    Effect.gen(function* () {
      yield* untilState(halves, "loops", "disabled")
      expect(yield* halves.get("first")).toBe("active")
      expect(yield* halves.get("last")).toBe("active")
    }),
  )
  expect(fixture.launches).toContainEqual(["first", "last"])
  expect(fixture.logs.some((line) => /^loops: .*Moved to quarantine/.test(line))).toBe(true)
  expect(fixture.logs.some((line) => /^loops: .*Disabled for blocking/.test(line))).toBe(true)
  expect(fixture.workerGroups).toContain("quarantine:loops")
  expect(fixture.hosts.launched).toBe(1)
})

test("a user plugin that blocks leaves the built-in plugins' worker running", async () => {
  const fixture = setup({ loops: "blocks", fine: "ok" }, { core: "ok" })
  await run(fixture, (halves) =>
    Effect.gen(function* () {
      yield* until(() => fixture.launches.some((active) => active.includes("fine")))
      yield* untilState(halves, "loops", "disabled")
      expect(yield* halves.get("core")).toBe("active")
    }),
  )
  expect(fixture.events.filter((event) => event === "activate /builtin/core.mjs")).toHaveLength(1)
  expect(fixture.events).not.toContain("restart builtin")
  expect(fixture.workerGroups.sort()).toEqual(["builtin", "quarantine:loops", "shared", "shared"])
  expect(fixture.hosts.launched).toBe(1)
})

test("a user plugin that makes its worker stop leaves the built-in plugins' worker running", async () => {
  const fixture = setup({ quits: "exits", fine: "ok" }, { core: "ok" })
  await run(fixture, (halves) =>
    Effect.gen(function* () {
      yield* until(() => fixture.launches.at(-1)?.includes("fine") === true)
      expect(yield* halves.get("quits")).toBe("disabled")
    }),
  )
  expect(fixture.logs.some((line) => /^quits: .*Disabled for stopping/.test(line))).toBe(true)
  expect(fixture.events.filter((event) => event === "activate /builtin/core.mjs")).toHaveLength(1)
  expect(fixture.hosts.launched).toBe(1)
})

test("a worker that does not stop when asked gets the host process killed, its culprit moved to quarantine, and the built-in plugins keep running", async () => {
  const fixture = setup({ stuck: "blocks-unstoppable", fine: "ok" }, { core: "ok" })
  await run(fixture, (halves) =>
    Effect.gen(function* () {
      yield* until(() => fixture.hosts.launched === 2 && fixture.launches.at(-1)?.[0] === "fine")
      expect(fixture.hosts.closed).toBeGreaterThanOrEqual(1)
      expect(yield* halves.get("core")).toBe("active")
    }),
  )
  expect(fixture.logs.some((line) => /^stuck: .*Moved to quarantine/.test(line))).toBe(true)
  expect(fixture.events.filter((event) => event === "activate /builtin/core.mjs")).toHaveLength(1)
})

test("a host process slow to start does not count against its first plugin's activate limit", async () => {
  const fixture = setup({ a: "ok" })
  fixture.hosts.startDelay = 100
  await run(fixture, (halves) => untilState(halves, "a", "active"))
  expect(fixture.persisted.size).toBe(0)
})

test("a host process that fails to start is started again later, and its plugins activate then", async () => {
  const fixture = setup({ a: "ok" })
  fixture.hosts.failedStarts = 2
  await run(fixture, (halves) => untilState(halves, "a", "active"))
  expect(fixture.hosts.launched).toBe(1)
  expect(fixture.logs.some((line) => line.includes("Disabled"))).toBe(false)
})

test("with only built-in plugins, no host process starts and their worker runs in the server", async () => {
  const fixture = setup({}, { core: "ok", other: "ok" })
  await run(fixture, () => until(() => fixture.launches[0]?.length === 2))
  expect(fixture.workerGroups).toEqual(["builtin"])
  expect(fixture.hosts).toMatchObject({ launched: 0, inServer: 1 })
})

test("a built-in plugin that blocks its worker once is activated again with the others, and its log names what it ran", async () => {
  const fixture = setup({}, { core: "ok", once: "blocks-once" })
  await run(fixture, (halves) =>
    Effect.gen(function* () {
      yield* untilState(halves, "once", "active")
      expect(yield* halves.get("core")).toBe("active")
    }),
  )
  expect(fixture.launches.at(-1)).toEqual(["core", "once"])
  expect(fixture.persisted.size).toBe(0)
  expect(
    fixture.logs.some((line) => /^once: .*First time blocking.*the poll status/.test(line)),
  ).toBe(true)
})

test("a built-in plugin that blocks again once the time has passed is activated again, not disabled", async () => {
  const fixture = setup({}, { core: "ok", loops: "blocks" })
  await run(fixture, () => until(() => fixture.launches.length >= 4), {
    ...timings,
    secondBlockWithin: Duration.millis(1),
  })
  expect(fixture.persisted.size).toBe(0)
  expect(fixture.logs.some((line) => line.includes("Disabled"))).toBe(false)
})

test("a built-in plugin that blocks its worker twice is disabled and stays so, and the worker is replaced in the server with the others active", async () => {
  const fixture = setup({}, { core: "ok", loops: "blocks" })
  await run(fixture, (halves) =>
    Effect.gen(function* () {
      yield* untilState(halves, "loops", "disabled")
      yield* until(() => fixture.launches[2]?.join() === "core")
      expect(yield* halves.get("core")).toBe("active")
    }),
  )
  expect([...fixture.persisted]).toEqual(["loops"])
  expect(fixture.workerGroups).toEqual(["builtin", "builtin", "builtin"])
  expect(fixture.hosts.launched).toBe(0)
})

test("a built-in plugins' worker that does not stop when asked is left, and their server halves stay off with no new worker", async () => {
  const fixture = setup({ fine: "ok" }, { core: "ok", stuck: "blocks-unstoppable" })
  await run(fixture, (halves) =>
    Effect.gen(function* () {
      yield* untilState(halves, "stuck", "disabled")
      yield* untilState(halves, "core", "failed")
      yield* Effect.sleep(Duration.millis(50))
      expect(yield* halves.get("fine")).toBe("active")
    }),
  )
  expect([...fixture.persisted]).toEqual(["stuck"])
  expect(fixture.workerGroups.filter((group) => group === "builtin")).toHaveLength(1)
  expect(
    fixture.logs.some((line) => /^core: .*off until ivin restarts.*held by stuck/.test(line)),
  ).toBe(true)
  expect(fixture.hosts.launched).toBe(1)
})

test("the host process stops once the last plugin it ran is gone, and starts again for the next one, with the built-in plugins left alone", async () => {
  const fixture = setup({ late: "ok" }, { core: "ok" })
  const folder = fixture.folders[0]!
  fixture.folders.length = 0
  await run(fixture, (halves, reloads) =>
    Effect.gen(function* () {
      yield* untilState(halves, "core", "active")
      fixture.folders.push(folder)
      yield* reloads.request("late")
      yield* untilState(halves, "late", "active")
      expect(fixture.hosts.launched).toBe(1)
      fixture.folders.length = 0
      yield* reloads.request("late")
      yield* until(() => fixture.hosts.closed === 1)
      fixture.folders.push(folder)
      yield* reloads.request("late")
      yield* until(() => fixture.hosts.launched === 2)
      yield* untilState(halves, "late", "active")
    }),
  )
  expect(fixture.events.filter((event) => event === "activate /builtin/core.mjs")).toHaveLength(1)
})

test("a host process that exits on its own has its plugins activated again in a new one, and the built-in plugins left alone", async () => {
  const fixture = setup({ a: "ok", b: "ok" }, { core: "ok" })
  await run(fixture, () =>
    Effect.gen(function* () {
      yield* until(() => fixture.launches.some((active) => active.join() === "a,b"))
      yield* Deferred.succeed(fixture.hosts.exits.at(-1)!, { reason: "signal SIGSEGV" })
      yield* until(() => fixture.hosts.launched === 2)
      yield* until(() => fixture.launches.filter((active) => active.join() === "a,b").length === 2)
    }),
  )
  expect(fixture.events.filter((event) => event === "activate /builtin/core.mjs")).toHaveLength(1)
  expect(fixture.logs.some((line) => line.includes("Disabled"))).toBe(false)
})

test("a half that blocks its worker after its activate returned is moved to quarantine, and the worker is replaced with the others active", async () => {
  const fixture = setup({ first: "ok", later: "blocks-later", last: "ok" })
  await run(fixture, (halves) =>
    Effect.gen(function* () {
      yield* untilState(halves, "later", "active")
      yield* until(() => fixture.launches.some((active) => active.join() === "first,last"))
      expect(yield* halves.get("first")).toBe("active")
      expect(fixture.workerGroups).toContain("quarantine:later")
    }),
  )
  expect(fixture.logs.some((line) => /^later: .*Moved to quarantine/.test(line))).toBe(true)
})

test("a block with no plugin to blame disables nobody, and the worker is replaced", async () => {
  const fixture = setup({ first: "ok", unknown: "blocks-unknown" })
  await run(fixture, (halves) =>
    Effect.gen(function* () {
      yield* until(() => fixture.launches.length >= 2)
      expect(yield* halves.get("first")).toBe("active")
      expect(yield* halves.get("unknown")).toBe("active")
    }),
  )
  expect(fixture.logs.some((line) => line.includes("Disabled"))).toBe(false)
})

test("a half that makes its worker stop is disabled, and the others come back active", async () => {
  const fixture = setup({ first: "ok", quits: "exits", last: "ok" })
  await run(fixture, (halves) =>
    Effect.gen(function* () {
      yield* untilState(halves, "quits", "disabled")
      yield* until(() => fixture.launches.some((active) => active.join() === "first,last"))
    }),
  )
  expect(fixture.logs.some((line) => /^quits: .*Disabled.*exited with code 1/.test(line))).toBe(
    true,
  )
})

test("a half that failed to activate is not activated again when its worker is replaced", async () => {
  const fixture = setup({ bad: "throws", loops: "blocks", fine: "ok" })
  await run(fixture, () => until(() => fixture.launches.some((active) => active.includes("fine"))))
  expect(fixture.logs.filter((line) => line.startsWith("bad:"))).toHaveLength(1)
})

test("no host starts when no plugin has a server half", async () => {
  const fixture = setup({})
  await run(fixture, () => Effect.sleep(Duration.millis(50)))
  expect(fixture.hosts.launched).toBe(0)
})

test("a reload request deactivates the running half and activates the new version", async () => {
  const fixture = setup({ a: "ok" })
  await run(fixture, (_, reloads) =>
    Effect.gen(function* () {
      yield* until(() => fixture.events.length === 1)
      fixture.versions["a"] = 2
      yield* reloads.request("a")
      yield* until(() => fixture.events.length === 3)
    }),
  )
  expect(fixture.events).toEqual([
    "activate /cache/a-1.mjs",
    "deactivate a",
    "activate /cache/a-2.mjs",
  ])
  expect(fixture.workerGroups).toEqual(["shared", "quarantine:a"])
})

test("a half that failed to activate is activated again by a reload", async () => {
  const fixture = setup({ bad: "throws", good: "ok" })
  await run(fixture, (halves, reloads) =>
    Effect.gen(function* () {
      yield* until(() => fixture.launches[0]?.includes("good") === true)
      expect(yield* halves.get("bad")).toBe("failed")
      yield* reloads.request("bad", true)
      yield* until(
        () => fixture.events.filter((e) => e.startsWith("activate /cache/bad")).length === 2,
      )
    }),
  )
})

test("a reload of a plugin that fails to compile leaves the running version alone", async () => {
  const fixture = setup({ a: "ok" })
  await run(fixture, (halves, reloads) =>
    Effect.gen(function* () {
      yield* until(() => fixture.events.length === 1)
      fixture.failing.add("a")
      yield* reloads.request("a")
      yield* until(() => fixture.logs.some((line) => line.includes("Could not compile")))
      expect(yield* halves.get("a")).toBe("active")
    }),
  )
  expect(fixture.events).toEqual(["activate /cache/a-1.mjs"])
})

test("the host starts when a reload brings the first server half", async () => {
  const fixture = setup({ late: "ok" })
  const folder = fixture.folders[0]!
  fixture.folders.length = 0
  await run(fixture, (halves, reloads) =>
    Effect.gen(function* () {
      yield* Effect.sleep(Duration.millis(30))
      expect(fixture.hosts.launched).toBe(0)
      fixture.folders.push(folder)
      yield* reloads.request("late")
      yield* until(() => fixture.events.length === 1)
      expect(yield* halves.get("late")).toBe("active")
    }),
  )
})

test("an idle worker is replaced once enough versions have piled up, and the new one runs the current halves", async () => {
  const fixture = setup({ a: "ok" })
  await run(
    fixture,
    (_, reloads) =>
      Effect.gen(function* () {
        yield* until(() => fixture.events.length === 1)
        fixture.versions["a"] = 2
        yield* reloads.request("a")
        yield* until(() => fixture.launches.length === 3)
        yield* until(
          () =>
            fixture.events.at(-1) === "activate /cache/a-2.mjs" &&
            fixture.launches[2]?.length === 1,
        )
      }),
    { ...timings, maxReloads: 1 },
  )
  expect(fixture.logs.some((line) => /Disabled/.test(line))).toBe(false)
  expect(fixture.hosts.launched).toBe(1)
})

test("a save that left the compiled file as it was only puts the plugin in quarantine, and a forced request swaps it", async () => {
  const fixture = setup({ a: "ok" })
  await run(fixture, (_, reloads) =>
    Effect.gen(function* () {
      yield* until(() => fixture.events.length === 1)
      yield* reloads.request("a")
      yield* until(() => fixture.events.length === 3)
      yield* reloads.request("a")
      yield* Effect.sleep(Duration.millis(30))
      expect(fixture.events).toHaveLength(3)
      yield* reloads.request("a", true)
      yield* until(() => fixture.events.length === 5)
    }),
  )
  expect(fixture.events.slice(0, 3)).toEqual([
    "activate /cache/a-1.mjs",
    "deactivate a",
    "activate /cache/a-1.mjs",
  ])
})

test("a half whose activate never settles is stopped and failed, and the others still activate", async () => {
  const fixture = setup({ first: "ok", stuck: "hangs", last: "ok" })
  await run(fixture, (halves) =>
    Effect.gen(function* () {
      yield* until(() => fixture.events.includes("activate /cache/last-1.mjs"))
      yield* until(() => fixture.logs.some((line) => /^stuck: .*within 0.06 s/.test(line)))
      expect(yield* halves.get("stuck")).toBe("failed")
      expect(yield* halves.get("last")).toBe("active")
    }),
  )
  expect(fixture.events).toContain("deactivate stuck")
  expect([...fixture.persisted]).toEqual(["stuck"])
})

test("a reload still runs after a half whose activate never settles", async () => {
  const fixture = setup({ stuck: "hangs", other: "ok" })
  await run(fixture, (halves, reloads) =>
    Effect.gen(function* () {
      fixture.versions["other"] = 2
      yield* reloads.request("other")
      yield* until(() => fixture.events.includes("activate /cache/other-2.mjs"))
      expect(yield* halves.get("other")).toBe("active")
    }),
  )
})

test("a worker that stops with no culprit is replaced after delays that double up to the cap", async () => {
  const fixture = setup({ first: "ok", unknown: "blocks-unknown" })
  await run(fixture, () => until(() => fixture.launches.length >= 6))
  const gaps = fixture.launchTimes.slice(1).map((time, i) => time - fixture.launchTimes[i]!)
  expect(gaps[3]!).toBeGreaterThan(gaps[0]!)
})

test("a plugin the host disabled is written to the disabled list", async () => {
  const fixture = setup({ first: "ok", loops: "blocks" })
  await run(fixture, () => until(() => fixture.persisted.size > 0))
  expect([...fixture.persisted]).toEqual(["loops"])
})

test("a plugin on the disabled list stays off when its files change", async () => {
  const fixture = setup({ first: "ok", loops: "blocks" })
  await run(fixture, (halves, reloads) =>
    Effect.gen(function* () {
      yield* untilState(halves, "loops", "disabled")
      fixture.versions["loops"] = 2
      const completed = yield* reloads.subscribeCompleted
      yield* reloads.request("loops")
      yield* completed.pipe(Stream.take(1), Stream.runDrain)
      expect(fixture.events).not.toContain("activate /cache/loops-2.mjs")
      expect(yield* halves.get("loops")).toBe("none")
    }).pipe(Effect.scoped),
  )
})

test("a plugin that blocks the shared worker once is moved to quarantine and runs again there", async () => {
  const fixture = setup({ first: "ok", once: "blocks-in-shared", last: "ok" })
  await run(fixture, (halves) =>
    Effect.gen(function* () {
      yield* untilState(halves, "once", "active")
      yield* until(() => fixture.launches.some((active) => active.join() === "first,last"))
      expect(yield* halves.isQuarantined("once")).toBe(true)
    }),
  )
  expect(fixture.workerGroups).toContain("quarantine:once")
  expect(fixture.logs.some((line) => line.includes("Disabled"))).toBe(false)
  expect(fixture.persisted.size).toBe(0)
})

test("a saved plugin runs in a quarantine worker of its own and the shared worker is left alone", async () => {
  const fixture = setup({ a: "ok", loops: "ok" })
  await run(fixture, (halves, reloads) =>
    Effect.gen(function* () {
      yield* until(() => fixture.launches[0]?.length === 2)
      fixture.versions["loops"] = 2
      yield* reloads.request("loops")
      yield* until(() => fixture.workerGroups.includes("quarantine:loops"))
      expect(yield* halves.isQuarantined("loops")).toBe(true)
      expect(fixture.events).not.toContain("restart shared")
    }),
  )
})

test("a plugin leaves quarantine after the time with no change, and is activated again in the shared worker", async () => {
  const fixture = setup({ a: "ok" })
  await run(
    fixture,
    (halves, reloads) =>
      Effect.gen(function* () {
        yield* until(() => fixture.events.length === 1)
        fixture.versions["a"] = 2
        yield* reloads.request("a")
        yield* until(() => fixture.events.includes("restart quarantine:a"))
        yield* until(() => fixture.events.at(-1) === "activate /cache/a-2.mjs")
        expect(yield* halves.isQuarantined("a")).toBe(false)
        expect(yield* halves.get("a")).toBe("active")
      }),
    { ...timings, quarantineFor: Duration.millis(60) },
  )
  expect(fixture.events.filter((event) => event === "activate /cache/a-2.mjs")).toHaveLength(2)
  expect(fixture.workerGroups).toEqual(["shared", "quarantine:a"])
})

test("a plugin saved again in quarantine stays there, and its time starts over from that save", async () => {
  const fixture = setup({ a: "ok" })
  let secondSave = 0
  let released = 0
  await run(
    fixture,
    (halves, reloads) =>
      Effect.gen(function* () {
        yield* until(() => fixture.events.length === 1)
        fixture.versions["a"] = 2
        yield* reloads.request("a")
        yield* until(() => fixture.events.length === 3)
        yield* Effect.sleep(Duration.millis(20))
        fixture.versions["a"] = 3
        secondSave = Date.now()
        yield* reloads.request("a")
        yield* until(() => fixture.events.includes("restart quarantine:a"))
        released = Date.now()
        expect(yield* halves.isQuarantined("a")).toBe(false)
      }),
    { ...timings, quarantineFor: Duration.millis(100) },
  )
  // A slower machine only lengthens this, so it cannot fail on speed.
  expect(released - secondSave).toBeGreaterThanOrEqual(100)
})

test("a built-in plugin is never put in quarantine", async () => {
  const fixture = setup({}, { core: "ok" })
  await run(fixture, (halves, reloads) =>
    Effect.gen(function* () {
      yield* until(() => fixture.events.length === 1)
      yield* reloads.request(builtinKey("core"), true)
      yield* until(() => fixture.events.length === 3)
      expect(yield* halves.isQuarantined("core")).toBe(false)
    }),
  )
  expect(fixture.workerGroups).toEqual(["builtin"])
})

test("a group with no activation or dispatch in flight is pinged less often", async () => {
  const idle = setup({ calm: "ok" })
  const idleTimings = { ...timings, heartbeatIdleEvery: Duration.millis(200) }
  await run(
    idle,
    (halves) =>
      Effect.gen(function* () {
        yield* untilState(halves, "calm", "active")
        idle.pings.length = 0
        yield* Effect.sleep(Duration.millis(150))
      }),
    idleTimings,
  )
  expect(idle.pings.length).toBeLessThanOrEqual(2)

  const busy = setup({ slow: "hangs" })
  await run(
    busy,
    () =>
      Effect.gen(function* () {
        yield* until(() => busy.events.includes("activate /cache/slow-1.mjs"))
        busy.pings.length = 0
        yield* Effect.sleep(Duration.millis(100))
      }),
    { ...idleTimings, activateLimit: Duration.seconds(5) },
  )
  expect(busy.pings.length).toBeGreaterThan(5)
})
