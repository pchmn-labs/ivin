import {
  type MiniApp,
  type MiniApps,
  type MiniAppOutput,
  MiniAppRpcs,
  type MiniAppRun,
} from "@ivin/contracts/mini-app"
import { ProjectRpcs } from "@ivin/contracts/project"
import { SessionRpcs } from "@ivin/contracts/session"
import { Deferred, Effect, Fiber, Layer, type Scope, Stream } from "effect"
import { TestClock } from "effect/testing"
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterAll, expect, test, vi } from "vitest"
import { layerFsMiniAppFiles } from "../modules/mini-app/adapters/fs-mini-app-files.ts"
import {
  MiniAppLauncher,
  MiniAppSpawnFailed,
  type MiniAppLauncherService,
  type MiniAppListeners,
} from "../modules/mini-app/usecases/mini-app-launcher.ts"
import { PluginSwitches } from "../modules/plugin/usecases/plugin-switches.ts"
import { ProjectPluginUpdates } from "../modules/plugin/usecases/project-plugin-updates.ts"
import { SessionStore } from "../modules/session/usecases/session-store.ts"
import { layerMiniAppServices as layerServices, miniAppHandlers } from "./handlers/mini-app.ts"
import { projectHandlers } from "./handlers/project.ts"
import { sessionHandlers } from "./handlers/session.ts"
import { type ClientOf, newDatabase, testServerFor } from "./test-server.ts"

const MiniAppTestRpcs = MiniAppRpcs.merge(ProjectRpcs, SessionRpcs)
type Client = ClientOf<typeof MiniAppTestRpcs>
const { makeClient, serverLayer } = testServerFor(
  MiniAppTestRpcs,
  Layer.mergeAll(miniAppHandlers, projectHandlers, sessionHandlers),
  layerServices,
)

// Real files and file watchers, with a fake process launcher: a test takes well under a second.
vi.setConfig({ testTimeout: 15_000 })

interface FakeProcess {
  readonly command: string
  readonly cwd: string
  readonly port: number
  readonly listeners: MiniAppListeners
  readonly env: Readonly<Record<string, string>>
  killed: boolean
}

const newLauncher = () => {
  const spawns: FakeProcess[] = []
  const open = new Set<number>()
  const installs: string[] = []
  const state = {
    nextPort: 41_000,
    installOk: true,
    installHangs: false,
    installKilled: false,
    installGate: null as Deferred.Deferred<void> | null,
    installOutcomes: [] as boolean[],
    spawnError: null as string | null,
    killGate: null as Deferred.Deferred<void> | null,
    killDelayMs: 0,
    taken: new Set<number>(),
  }
  const service: MiniAppLauncherService = {
    spawn: (command, cwd, port, listeners, env) =>
      Effect.suspend(() => {
        if (state.spawnError !== null) {
          return Effect.fail(new MiniAppSpawnFailed({ message: state.spawnError }))
        }
        const process: FakeProcess = { command, cwd, port, listeners, env, killed: false }
        spawns.push(process)
        return Effect.succeed({
          kill: Effect.gen(function* () {
            if (state.killGate !== null) yield* Deferred.await(state.killGate)
            if (state.killDelayMs > 0) {
              yield* Effect.promise(() => new Promise((r) => setTimeout(r, state.killDelayMs)))
            }
            process.killed = true
          }),
        })
      }),
    freePort: (preferred) =>
      Effect.sync(() =>
        preferred !== null && !state.taken.has(preferred) ? preferred : state.nextPort++,
      ),
    portAccepts: (port) => Effect.sync(() => open.has(port)),
    install: (folder, onOutput) =>
      Effect.sync(() => {
        installs.push(folder)
        onOutput("installed\n")
        const outcome = state.installOutcomes.shift() ?? state.installOk
        const gate = state.installGate
        return {
          done: state.installHangs
            ? Effect.never
            : gate === null
              ? Effect.succeed(outcome)
              : Effect.as(Deferred.await(gate), outcome),
          kill: Effect.sync(() => void (state.installKilled = true)),
        }
      }),
  }
  return { service, spawns, open, installs, state }
}
type Launcher = ReturnType<typeof newLauncher>

const madeFolders: string[] = []
afterAll(() => {
  for (const made of madeFolders) rmSync(made, { recursive: true, force: true })
})
const realFolder = (prefix: string) => {
  const made = realpathSync(mkdtempSync(join(tmpdir(), prefix)))
  madeFolders.push(made)
  return made
}

const writeApp = (
  apps: string,
  dir: string,
  manifest: object,
  extra: Record<string, string> = {},
) => {
  const folder = join(apps, dir)
  mkdirSync(folder, { recursive: true })
  writeFileSync(join(folder, "app.json"), JSON.stringify(manifest))
  for (const [file, text] of Object.entries(extra)) writeFileSync(join(folder, file), text)
  return folder
}

const newProject = () => {
  const project = realFolder("ivin-apps-project-")
  mkdirSync(join(project, ".git"))
  return project
}

interface World {
  readonly home: string
  readonly userApps: string
  readonly launcher: Launcher
  readonly db: ReturnType<typeof newDatabase>
}

const newWorld = (db = newDatabase()): World => {
  const home = realFolder("ivin-apps-home-")
  const userApps = join(home, "apps")
  mkdirSync(userApps)
  return { home, userApps, launcher: newLauncher(), db }
}

type Use<A, E> = (
  client: Client,
  world: World,
) => Effect.Effect<A, E, Scope.Scope | TestClock.TestClock | SessionStore>

const withApps = <A, E>(
  use: Use<A, E>,
  world = newWorld(),
  extra: Layer.Layer<never> = Layer.empty,
) =>
  Effect.runPromise(
    makeClient().pipe(
      Effect.flatMap((client) => use(client, world)),
      Effect.provide(
        serverLayer({
          db: world.db,
          services: layerServices.pipe(
            Layer.provideMerge(
              Layer.mergeAll(
                Layer.succeed(MiniAppLauncher)(world.launcher.service),
                layerFsMiniAppFiles(world.home),
                extra,
              ),
            ),
          ),
        }),
      ),
      Effect.provide(TestClock.layer()),
      Effect.scoped,
    ),
  )

const realSleep = (ms: number) =>
  Effect.promise(() => new Promise((resolve) => setTimeout(resolve, ms)))

// Reads until `done`, advancing the test clock by `advance` between reads (the process, the poll and the restart delay sleep on it).
const eventually = <A, E>(
  read: Effect.Effect<A, E>,
  done: (value: A) => boolean,
  advance: Parameters<typeof TestClock.adjust>[0] | null = null,
) =>
  Effect.gen(function* () {
    let value = yield* read
    for (let attempt = 0; attempt < 1500 && !done(value); attempt++) {
      if (advance !== null) yield* TestClock.adjust(advance)
      yield* realSleep(5)
      value = yield* read
    }
    expect(done(value)).toBe(true)
    return value
  })

const listIn = (client: Client, folder: string) => client["miniApp.list"]({ folder })

const appOf = (snapshot: MiniApps, id: string): MiniApp => {
  const app = snapshot.apps.find((candidate) => candidate.id === id)
  if (app === undefined) throw new Error(`no mini-app ${id}`)
  return app
}

const runsOf = (client: Client, folder: string, id: string) =>
  listIn(client, folder).pipe(Effect.map((snapshot) => appOf(snapshot, id).runs))

const stateOf = (client: Client, folder: string, id: string, at = id) =>
  runsOf(client, folder, id).pipe(
    Effect.map((runs) => runs.find((run) => run.folder === at)?.state),
  )

const spawned = (
  world: World,
  count: number,
  advance: Parameters<typeof TestClock.adjust>[0] | null = null,
) =>
  eventually(
    Effect.sync(() => world.launcher.spawns.length),
    (length) => length >= count,
    advance,
  )

const outputOf = (client: Client, appId: string, folder?: string) =>
  client["miniApp.output"]({ appId, ...(folder === undefined ? {} : { folder }) }).pipe(
    Stream.take(1),
    Stream.runCollect,
    Effect.map((events) => events[0]!.data),
  )

const hashAfterChange = (client: Client, folder: string, id: string, before: string) =>
  eventually(
    listIn(client, folder).pipe(Effect.map((snapshot) => appOf(snapshot, id))),
    (app) => app.hash !== before,
  )

const userApp = (world: World, manifest: object = {}, extra: Record<string, string> = {}) =>
  writeApp(world.userApps, "hello", { name: "Hello", start: "node server.js", ...manifest }, extra)

test("start runs the command from the folder with a free port and is running once the port accepts", async () => {
  const world = newWorld()
  const id = userApp(world)
  const result = await withApps(
    (client) =>
      Effect.gen(function* () {
        const started = yield* client["miniApp.start"]({ appId: id })
        yield* spawned(world, 1)
        const waiting = yield* stateOf(client, id, id)
        world.launcher.open.add(world.launcher.spawns[0]!.port)
        const running = yield* eventually(
          stateOf(client, id, id),
          (state) => state?._tag === "running",
          "250 millis",
        )
        return { started, waiting, running }
      }),
    world,
  )

  expect(result.started).toEqual({
    folder: id,
    projectPath: null,
    sessionId: null,
    state: { _tag: "starting", restarts: 0 },
  })
  expect(world.launcher.spawns).toHaveLength(1)
  expect(world.launcher.spawns[0]).toMatchObject({ command: "node server.js", cwd: id })
  expect(result.waiting).toEqual({ _tag: "starting", restarts: 0 })
  expect(result.running).toEqual({ _tag: "running", port: world.launcher.spawns[0]!.port })
})

test("a mini-app that is not found or has no copy in the folder is refused", async () => {
  const world = newWorld()
  const id = userApp(world)
  const errors = await withApps(
    (client) =>
      Effect.gen(function* () {
        const missing = yield* Effect.flip(client["miniApp.start"]({ appId: "/nowhere/app" }))
        const elsewhere = yield* Effect.flip(
          client["miniApp.start"]({ appId: id, folder: "/tmp/elsewhere" }),
        )
        const stopMissing = yield* Effect.flip(client["miniApp.stop"]({ appId: "/nowhere/app" }))
        const restartIdle = yield* Effect.flip(client["miniApp.restart"]({ appId: id }))
        return { missing, elsewhere, stopMissing, restartIdle }
      }),
    world,
  )

  expect(errors.missing).toMatchObject({ _tag: "MiniAppNotFound" })
  expect(errors.elsewhere).toMatchObject({ _tag: "MiniAppRunNotFound", folder: "/tmp/elsewhere" })
  expect(errors.stopMissing).toMatchObject({ _tag: "MiniAppNotFound" })
  expect(errors.restartIdle).toMatchObject({ _tag: "MiniAppRunNotFound" })
})

test("invalid manifests are listed with the rule they break", async () => {
  const world = newWorld()
  userApp(world)
  writeApp(world.userApps, "broken", { name: "Broken" })
  mkdirSync(join(world.userApps, "empty"))
  const snapshot = await withApps((client) => listIn(client, "/"), world)

  expect(snapshot.apps.map((app) => app.name)).toEqual(["Hello"])
  expect(snapshot.invalid).toEqual([
    { folder: join(world.userApps, "broken"), message: "start must be a non-empty string." },
    { folder: join(world.userApps, "empty"), message: "app.json is missing." },
  ])
})

test("stop kills the process and drops the run", async () => {
  const world = newWorld()
  const id = userApp(world)
  const runs = await withApps(
    (client) =>
      Effect.gen(function* () {
        yield* client["miniApp.start"]({ appId: id })
        yield* spawned(world, 1)
        yield* client["miniApp.stop"]({ appId: id })
        return yield* runsOf(client, id, id)
      }),
    world,
  )

  expect(world.launcher.spawns[0]!.killed).toBe(true)
  expect(runs).toEqual([])
})

test("restart stops the process and starts a new one with the restart count back to zero", async () => {
  const world = newWorld()
  const id = userApp(world)
  const restarted = await withApps(
    (client) =>
      Effect.gen(function* () {
        yield* client["miniApp.start"]({ appId: id })
        yield* spawned(world, 1)
        world.launcher.spawns[0]!.listeners.onExit(1)
        yield* eventually(
          stateOf(client, id, id),
          (state) => state?._tag === "starting" && state.restarts === 1,
          "1 second",
        )
        yield* spawned(world, 2, "1 second")
        const run = yield* client["miniApp.restart"]({ appId: id })
        yield* spawned(world, 3)
        return run
      }),
    world,
  )

  expect(restarted.state).toEqual({ _tag: "starting", restarts: 0 })
  expect(world.launcher.spawns[1]!.killed).toBe(true)
  expect(world.launcher.spawns).toHaveLength(3)
})

test("an exit nobody asked for restarts the process three times, then the run is failed with its output", async () => {
  const world = newWorld()
  const id = userApp(world)
  const result = await withApps(
    (client) =>
      Effect.gen(function* () {
        yield* client["miniApp.start"]({ appId: id })
        for (let round = 1; round <= 3; round++) {
          yield* spawned(world, round)
          world.launcher.spawns[round - 1]!.listeners.onData(`boom ${round}\n`)
          world.launcher.spawns[round - 1]!.listeners.onExit(1)
          yield* spawned(world, round + 1, "1 second")
        }
        world.launcher.spawns[3]!.listeners.onExit(2)
        const state = yield* eventually(
          stateOf(client, id, id),
          (value) => value?._tag === "failed",
          "1 second",
        )
        return { state, output: yield* outputOf(client, id), runs: yield* runsOf(client, id, id) }
      }),
    world,
  )

  expect(world.launcher.spawns).toHaveLength(4)
  expect(result.state).toMatchObject({ _tag: "failed", restarts: 3 })
  expect(result.state?._tag === "failed" && result.state.reason).toContain("code 2")
  expect(result.output).toContain("boom 1\n")
  expect(result.output).toContain("[ivin] exited with code 1, restarting\n")
  expect(result.runs).toHaveLength(1)
})

test("a failed run starts again with start", async () => {
  const world = newWorld()
  const id = userApp(world)
  world.launcher.state.spawnError = "spawn /bin/sh ENOENT"
  const result = await withApps(
    (client) =>
      Effect.gen(function* () {
        yield* client["miniApp.start"]({ appId: id })
        const failed = yield* eventually(
          stateOf(client, id, id),
          (state) => state?._tag === "failed",
        )
        world.launcher.state.spawnError = null
        yield* client["miniApp.start"]({ appId: id })
        yield* spawned(world, 1)
        return failed
      }),
    world,
  )

  expect(result).toMatchObject({ _tag: "failed", reason: "spawn /bin/sh ENOENT" })
})

test("a process whose port never opens is killed and failed after 60 seconds", async () => {
  const world = newWorld()
  const id = userApp(world)
  const state = await withApps(
    (client) =>
      Effect.gen(function* () {
        yield* client["miniApp.start"]({ appId: id })
        yield* spawned(world, 1)
        yield* TestClock.adjust("59 seconds")
        const before = yield* stateOf(client, id, id)
        const after = yield* eventually(
          stateOf(client, id, id),
          (value) => value?._tag === "failed",
          "1 second",
        )
        return { before, after }
      }),
    world,
  )

  expect(state.before?._tag).toBe("starting")
  expect(state.after).toMatchObject({ _tag: "failed", reason: "did not open its port in 60 s" })
  expect(world.launcher.spawns[0]!.killed).toBe(true)
})

test("every run stops when the server's scope closes", async () => {
  const world = newWorld()
  const id = userApp(world)
  await withApps(
    (client) =>
      Effect.gen(function* () {
        yield* client["miniApp.start"]({ appId: id })
        yield* spawned(world, 1)
      }),
    world,
  )

  expect(world.launcher.spawns[0]!.killed).toBe(true)
})

test("the mini-apps of a project and of the user are listed with their trust", async () => {
  const world = newWorld()
  const project = newProject()
  userApp(world, { display: "window" })
  const projectApp = writeApp(join(project, ".ivin", "apps"), "demo", {
    name: "Demo",
    start: "node demo.js",
    permissions: { notify: ["show"] },
  })
  const result = await withApps(
    (client) =>
      Effect.gen(function* () {
        yield* client["project.open"]({ path: project })
        return yield* listIn(client, project)
      }),
    world,
  )

  expect(result.apps.map((app) => [app.name, app.scope, app.display])).toEqual([
    ["Demo", "project", "page"],
    ["Hello", "user", "window"],
  ])
  expect(appOf(result, projectApp)).toMatchObject({
    projectPath: project,
    permissions: ["notify.show"],
    trust: "new",
    permissionsChanged: true,
  })
  expect(appOf(result, join(world.userApps, "hello"))).toMatchObject({
    trust: "trusted",
    projectPath: null,
  })
})

const projectWorld = () => {
  const world = newWorld(newDatabase({ trusted: true }))
  const project = newProject()
  const apps = join(project, ".ivin", "apps")
  const id = writeApp(
    apps,
    "demo",
    { name: "Demo", start: "node demo.js", edit: "vite" },
    { "a.js": "1" },
  )
  return { world, project, apps, id }
}

const openProject = (client: Client, project: string) => client["project.open"]({ path: project })

const worktreeSession = (client: Client, project: string, workingFolder: string) =>
  Effect.gen(function* () {
    const { id } = yield* client["session.create"]({ projectPath: project })
    yield* (yield* SessionStore).setWorkingFolder(id, workingFolder, "feature")
    return id
  })

const copyApp = (apps: string, folder: string, files: Record<string, string> = {}) => {
  const copy = writeApp(
    folder,
    "demo",
    { name: "Demo", start: "node demo.js", edit: "vite" },
    {
      "a.js": "1",
      ...files,
    },
  )
  return copy
}

test("a project mini-app whose content is not trusted does not run until the user trusts the hash shown", async () => {
  const { world, project, id } = projectWorld()
  const result = await withApps(
    (client) =>
      Effect.gen(function* () {
        yield* openProject(client, project)
        const shown = appOf(yield* listIn(client, project), id)
        const refused = yield* Effect.flip(client["miniApp.start"]({ appId: id }))
        yield* client["miniApp.trust"]({ appId: id, hash: shown.hash })
        const trusted = appOf(yield* listIn(client, project), id)
        const started = yield* client["miniApp.start"]({ appId: id })
        writeFileSync(join(id, "a.js"), "2")
        const changed = yield* hashAfterChange(client, project, id, shown.hash)
        const refusedAgain = yield* Effect.flip(client["miniApp.start"]({ appId: id }))
        return { shown, refused, trusted, started, changed, refusedAgain }
      }),
    world,
  )

  expect(result.shown).toMatchObject({ trust: "new", permissionsChanged: false })
  expect(result.refused).toMatchObject({ _tag: "MiniAppNotTrusted", appId: id })
  expect(result.trusted.trust).toBe("trusted")
  expect(result.started.state._tag).toBe("starting")
  expect(result.changed).toMatchObject({ trust: "changed", permissionsChanged: false })
  expect(result.refusedAgain).toMatchObject({ _tag: "MiniAppNotTrusted" })
  expect(world.launcher.spawns.length).toBeLessThanOrEqual(1)
})

test("trusting a hash the content moved on from trusts nothing", async () => {
  const { world, project, id } = projectWorld()
  const trust = await withApps(
    (client) =>
      Effect.gen(function* () {
        yield* openProject(client, project)
        const shown = appOf(yield* listIn(client, project), id)
        writeFileSync(join(id, "a.js"), "changed meanwhile")
        yield* client["miniApp.trust"]({ appId: id, hash: shown.hash })
        return appOf(yield* listIn(client, project), id).trust
      }),
    world,
  )

  expect(trust).toBe("new")
})

test("full trust adopts a change that keeps the permissions, and asks about one that changes them", async () => {
  const { world, project, id } = projectWorld()
  world.db.prepare("INSERT INTO project_plugin_full_trust (project) VALUES (?)").run(project)
  const result = await withApps(
    (client) =>
      Effect.gen(function* () {
        yield* openProject(client, project)
        const first = appOf(yield* listIn(client, project), id)
        writeFileSync(join(id, "a.js"), "2")
        const edited = yield* hashAfterChange(client, project, id, first.hash)
        writeFileSync(
          join(id, "app.json"),
          JSON.stringify({ name: "Demo", start: "x", permissions: { notify: ["show"] } }),
        )
        const widened = yield* hashAfterChange(client, project, id, edited.hash)
        return { first, edited, widened }
      }),
    world,
  )

  expect(result.first.trust).toBe("trusted")
  expect(result.edited).toMatchObject({ trust: "trusted", permissionsChanged: false })
  expect(result.widened).toMatchObject({ trust: "changed", permissionsChanged: true })
})

test("a second folder of the project runs a second copy on a second port, and only a trusted content runs", async () => {
  const { world, project, id } = projectWorld()
  const worktree = realFolder("ivin-apps-worktree-")
  const copy = copyApp(id, join(worktree, ".ivin", "apps"))
  const result = await withApps(
    (client) =>
      Effect.gen(function* () {
        yield* openProject(client, project)
        const sessionId = yield* worktreeSession(client, project, worktree)
        yield* client["miniApp.trust"]({
          appId: id,
          hash: appOf(yield* listIn(client, project), id).hash,
        })
        yield* client["miniApp.start"]({ appId: id })
        yield* client["miniApp.start"]({ appId: id, folder: copy })
        yield* spawned(world, 2)
        const runs = yield* runsOf(client, worktree, id)
        writeFileSync(join(copy, "a.js"), "changed in the worktree")
        const refused = yield* Effect.flip(client["miniApp.restart"]({ appId: id, folder: copy }))
        const outside = yield* Effect.flip(
          client["miniApp.start"]({
            appId: id,
            folder: join(realFolder("ivin-apps-other-"), ".ivin", "apps", "demo"),
          }),
        )
        return { sessionId, runs, refused, outside }
      }),
    world,
  )

  // The two runs launch in the background, in either order.
  const first = world.launcher.spawns.find((spawn) => spawn.cwd === id)
  const second = world.launcher.spawns.find((spawn) => spawn.cwd === copy)
  expect(first).toBeDefined()
  expect(second).toBeDefined()
  expect(first!.port).not.toBe(second!.port)
  expect(first!.env["IVIN_APP_DATA_DIR"]).not.toBe(second!.env["IVIN_APP_DATA_DIR"])
  expect(result.runs.map((run) => run.folder).toSorted()).toEqual([copy, id].toSorted())
  expect(result.refused).toMatchObject({ _tag: "MiniAppNotTrusted" })
  expect(result.outside).toMatchObject({ _tag: "MiniAppRunNotFound" })
})

test("stop without a folder stops every run of the mini-app", async () => {
  const { world, project, id } = projectWorld()
  const worktree = realFolder("ivin-apps-worktree-")
  const copy = copyApp(id, join(worktree, ".ivin", "apps"))
  const runs = await withApps(
    (client) =>
      Effect.gen(function* () {
        yield* openProject(client, project)
        yield* worktreeSession(client, project, worktree)
        yield* client["miniApp.trust"]({
          appId: id,
          hash: appOf(yield* listIn(client, project), id).hash,
        })
        yield* client["miniApp.start"]({ appId: id })
        yield* client["miniApp.start"]({ appId: id, folder: copy })
        yield* spawned(world, 2)
        yield* client["miniApp.stop"]({ appId: id })
        return yield* runsOf(client, project, id)
      }),
    world,
  )

  expect(runs).toEqual([])
  expect(world.launcher.spawns.map((spawn) => spawn.killed)).toEqual([true, true])
})

const lockApp = (world: World, lock: string) =>
  userApp(world, {}, { "package.json": "{}", "pnpm-lock.yaml": lock })

test("pnpm install runs when the lockfile changed since the last install, and not otherwise", async () => {
  const world = newWorld()
  const id = lockApp(world, "lock 1")
  const result = await withApps(
    (client) =>
      Effect.gen(function* () {
        yield* client["miniApp.start"]({ appId: id })
        yield* spawned(world, 1)
        const output = yield* outputOf(client, id)
        yield* client["miniApp.stop"]({ appId: id })
        yield* client["miniApp.start"]({ appId: id })
        yield* spawned(world, 2)
        const sameLock = world.launcher.installs.length
        yield* client["miniApp.stop"]({ appId: id })
        writeFileSync(join(id, "pnpm-lock.yaml"), "lock 2")
        yield* client["miniApp.start"]({ appId: id })
        yield* spawned(world, 3)
        return { output, sameLock }
      }),
    world,
  )

  expect(result.sameLock).toBe(1)
  expect(world.launcher.installs).toEqual([id, id])
  expect(result.output).toContain("installed\n")
  expect(readFileSync(join(id, "node_modules", ".ivin-install"), "utf8")).toHaveLength(64)
})

test("a mini-app with no package.json is not installed, and a failed install fails the run", async () => {
  const world = newWorld()
  const plain = userApp(world)
  const broken = writeApp(
    world.userApps,
    "broken-install",
    { name: "B", start: "x" },
    { "package.json": "{}", "pnpm-lock.yaml": "lock" },
  )
  world.launcher.state.installOk = false
  const state = await withApps(
    (client) =>
      Effect.gen(function* () {
        yield* client["miniApp.start"]({ appId: plain })
        yield* spawned(world, 1)
        yield* client["miniApp.start"]({ appId: broken })
        return yield* eventually(
          stateOf(client, broken, broken),
          (value) => value?._tag === "failed",
        )
      }),
    world,
  )

  expect(world.launcher.installs).toEqual([broken])
  expect(state).toMatchObject({ _tag: "failed", reason: "pnpm install failed." })
  expect(world.launcher.spawns).toHaveLength(1)
})

test("a mini-app with a package.json and no lockfile fails its start without an install", async () => {
  const world = newWorld()
  const id = userApp(world, {}, { "package.json": "{}" })
  const state = await withApps(
    (client) =>
      Effect.gen(function* () {
        yield* client["miniApp.start"]({ appId: id })
        return yield* eventually(stateOf(client, id, id), (value) => value?._tag === "failed")
      }),
    world,
  )

  expect(world.launcher.installs).toEqual([])
  expect(state).toMatchObject({ _tag: "failed", reason: expect.stringContaining("pnpm-lock.yaml") })
  expect(world.launcher.spawns).toHaveLength(0)
})

// Starts `id` for two open projects while the first install waits, and returns the installs seen before it ends.
const startForTwoProjects = (
  client: Client,
  world: World,
  id: string,
  projects: ReadonlyArray<string>,
  outcomes: boolean[],
) =>
  Effect.gen(function* () {
    const gate = yield* Deferred.make<void>()
    world.launcher.state.installGate = gate
    world.launcher.state.installOutcomes = outcomes
    for (const project of projects) {
      yield* openProject(client, project)
      yield* client["miniApp.start"]({ appId: id, projectPath: project })
    }
    yield* eventually(
      Effect.sync(() => world.launcher.installs.length),
      (count) => count >= 1,
    )
    yield* realSleep(50)
    const installsWhileWaiting = world.launcher.installs.length
    yield* Deferred.succeed(gate, undefined)
    return installsWhileWaiting
  })

test("two runs of one folder for two projects install it once, then both start", async () => {
  const world = newWorld()
  const id = lockApp(world, "lock")
  const projects = [newProject(), newProject()]
  const installsWhileWaiting = await withApps(
    (client) =>
      Effect.gen(function* () {
        const installs = yield* startForTwoProjects(client, world, id, projects, [true])
        yield* spawned(world, 2)
        return installs
      }),
    world,
  )

  expect(installsWhileWaiting).toBe(1)
  expect(world.launcher.installs).toEqual([id])
  expect(world.launcher.spawns.map((spawn) => spawn.env["IVIN_APP_PROJECT"])).toEqual(
    expect.arrayContaining(projects),
  )
})

test("when the folder's install fails, the run that waited for it installs again", async () => {
  const world = newWorld()
  const id = lockApp(world, "lock")
  const projects = [newProject(), newProject()]
  const result = await withApps(
    (client) =>
      Effect.gen(function* () {
        const installsWhileWaiting = yield* startForTwoProjects(client, world, id, projects, [
          false,
          true,
        ])
        yield* spawned(world, 1)
        const stateIn = (project: string) =>
          runsOf(client, project, id).pipe(
            Effect.map((runs) => runs.find((run) => run.projectPath === project)?.state._tag),
          )
        const states = yield* eventually(Effect.forEach(projects, stateIn), (tags) =>
          tags.includes("failed"),
        )
        return {
          installsWhileWaiting,
          states: states.toSorted((a, b) => (a ?? "").localeCompare(b ?? "")),
        }
      }),
    world,
  )

  expect(result.installsWhileWaiting).toBe(1)
  expect(world.launcher.installs).toEqual([id, id])
  expect(world.launcher.spawns).toHaveLength(1)
  expect(result.states).toEqual(["failed", "starting"])
})

const collectAttach = (client: Client, id: string) =>
  Effect.gen(function* () {
    const states: MiniAppRun[] = []
    const fiber = yield* client["miniApp.attach"]({ appId: id }).pipe(
      Stream.runForEach((run) => Effect.sync(() => void states.push(run))),
      Effect.forkChild,
    )
    return { states, fiber }
  })

test("attach starts the run and holds it, and the run stops 5 seconds after the last holder ends", async () => {
  const world = newWorld()
  const id = userApp(world)
  const result = await withApps(
    (client) =>
      Effect.gen(function* () {
        const first = yield* collectAttach(client, id)
        const second = yield* collectAttach(client, id)
        yield* spawned(world, 1)
        yield* Fiber.interrupt(first.fiber)
        yield* TestClock.adjust("10 seconds")
        const heldBySecond = world.launcher.spawns[0]!.killed
        yield* Fiber.interrupt(second.fiber)
        yield* TestClock.adjust("4 seconds")
        const inGrace = world.launcher.spawns[0]!.killed
        yield* TestClock.adjust("2 seconds")
        const runs = yield* eventually(runsOf(client, id, id), (list) => list.length === 0)
        return { heldBySecond, inGrace, runs, states: second.states }
      }),
    world,
  )

  expect(result.heldBySecond).toBe(false)
  expect(result.inGrace).toBe(false)
  expect(world.launcher.spawns[0]!.killed).toBe(true)
  expect(result.states[0]).toEqual({
    folder: id,
    projectPath: null,
    sessionId: null,
    state: { _tag: "starting", restarts: 0 },
  })
})

test("a holder that comes back within the grace keeps the run, and a started run outlives its holders", async () => {
  const world = newWorld()
  const id = userApp(world)
  const other = writeApp(world.userApps, "other", { name: "Other", start: "node other.js" })
  const result = await withApps(
    (client) =>
      Effect.gen(function* () {
        const first = yield* collectAttach(client, id)
        yield* spawned(world, 1)
        yield* Fiber.interrupt(first.fiber)
        yield* TestClock.adjust("3 seconds")
        const again = yield* collectAttach(client, id)
        yield* realSleep(20)
        yield* TestClock.adjust("30 seconds")
        const kept = !world.launcher.spawns[0]!.killed
        yield* Fiber.interrupt(again.fiber)

        yield* client["miniApp.start"]({ appId: other })
        const held = yield* collectAttach(client, other)
        yield* spawned(world, 2)
        yield* Fiber.interrupt(held.fiber)
        yield* TestClock.adjust("30 seconds")
        return { kept, startedKilled: world.launcher.spawns[1]!.killed }
      }),
    world,
  )

  expect(result).toEqual({ kept: true, startedKilled: false })
})

test("a background mini-app of the user starts with the server", async () => {
  const world = newWorld()
  userApp(world, { display: "background" })
  writeApp(world.userApps, "page-app", { name: "P", start: "node p.js" })
  await withApps(() => spawned(world, 1), world)

  expect(world.launcher.spawns.map((spawn) => spawn.command)).toEqual(["node server.js"])
})

test("a background mini-app of an open project starts with the server only once trusted", async () => {
  const { world, project, apps } = projectWorld()
  const id = writeApp(apps, "bg", { name: "Bg", start: "node bg.js", display: "background" })
  await withApps((client) => openProject(client, project), world)
  await withApps(
    (client) =>
      Effect.gen(function* () {
        yield* realSleep(100)
        expect(world.launcher.spawns).toHaveLength(0)
        yield* client["miniApp.trust"]({
          appId: id,
          hash: appOf(yield* listIn(client, project), id).hash,
        })
      }),
    world,
  )
  await withApps(() => spawned(world, 1), world)

  expect(world.launcher.spawns.map((spawn) => spawn.cwd)).toEqual([id])
})

test("a background mini-app starts as soon as the user trusts it, with no clock moving", async () => {
  const { world, project, apps } = projectWorld()
  const id = writeApp(apps, "bg", { name: "Bg", start: "node bg.js", display: "background" })
  await withApps(
    (client) =>
      Effect.gen(function* () {
        yield* openProject(client, project)
        const shown = appOf(yield* listIn(client, project), id)
        yield* realSleep(100)
        expect(world.launcher.spawns).toHaveLength(0)
        yield* client["miniApp.trust"]({ appId: id, hash: shown.hash })
        yield* spawned(world, 1)
      }),
    world,
  )

  expect(world.launcher.spawns.map((spawn) => spawn.cwd)).toEqual([id])
})

test("edit mode runs the edit command from the session's working folder without asking for trust", async () => {
  const { world, project, id } = projectWorld()
  const worktree = realFolder("ivin-apps-worktree-")
  const copy = copyApp(id, join(worktree, ".ivin", "apps"))
  const result = await withApps(
    (client) =>
      Effect.gen(function* () {
        yield* openProject(client, project)
        const sessionId = yield* worktreeSession(client, project, worktree)
        const run = yield* client["miniApp.startEdit"]({ appId: id, sessionId })
        yield* spawned(world, 1)
        // A change to the page is not asked about.
        writeFileSync(join(copy, "a.js"), "edited")
        yield* realSleep(300)
        const stillRunning = yield* stateOf(client, project, id, copy)
        return { sessionId, run, stillRunning, killed: world.launcher.spawns[0]!.killed }
      }),
    world,
  )

  expect(result.run).toEqual({
    folder: copy,
    projectPath: null,
    sessionId: result.sessionId,
    state: { _tag: "starting", restarts: 0 },
  })
  expect(world.launcher.spawns[0]).toMatchObject({ command: "vite", cwd: copy })
  expect(result.killed).toBe(false)
  expect(result.stillRunning?._tag).toBe("starting")
})

test("a change to the permissions in edit mode stops the run and asks again", async () => {
  const { world, project, id } = projectWorld()
  const worktree = realFolder("ivin-apps-worktree-")
  const copy = copyApp(id, join(worktree, ".ivin", "apps"))
  const state = await withApps(
    (client) =>
      Effect.gen(function* () {
        yield* openProject(client, project)
        const sessionId = yield* worktreeSession(client, project, worktree)
        yield* client["miniApp.startEdit"]({ appId: id, sessionId })
        yield* spawned(world, 1)
        yield* realSleep(100)
        writeFileSync(
          join(copy, "app.json"),
          JSON.stringify({
            name: "Demo",
            start: "node demo.js",
            edit: "vite",
            permissions: { notify: ["show"] },
          }),
        )
        return yield* eventually(
          stateOf(client, project, id, copy),
          (value) => value?._tag === "failed",
        )
      }),
    world,
  )

  expect(state).toMatchObject({
    _tag: "failed",
    reason: "Its declared permissions changed: start edit mode again to accept them.",
  })
  expect(world.launcher.spawns[0]!.killed).toBe(true)
})

test("edit mode fails for an unknown session and for a working folder that is gone", async () => {
  const { world, project, id } = projectWorld()
  const errors = await withApps(
    (client) =>
      Effect.gen(function* () {
        yield* openProject(client, project)
        const unknown = yield* Effect.flip(
          client["miniApp.startEdit"]({ appId: id, sessionId: "nope" }),
        )
        const sessionId = yield* worktreeSession(client, project, "/gone/worktree")
        const gone = yield* Effect.flip(client["miniApp.startEdit"]({ appId: id, sessionId }))
        return { unknown, gone }
      }),
    world,
  )

  expect(errors.unknown).toMatchObject({ _tag: "SessionNotFound" })
  expect(errors.gone).toMatchObject({ _tag: "WorkingFolderDeleted" })
})

test("watch sends a new snapshot when a mini-app appears and when trust changes", async () => {
  const { world, project, id } = projectWorld()
  const snapshots: MiniApps[] = []
  await withApps(
    (client) =>
      Effect.gen(function* () {
        yield* openProject(client, project)
        yield* client["miniApp.watch"]({ projectPath: project }).pipe(
          Stream.runForEach((snapshot) => Effect.sync(() => void snapshots.push(snapshot))),
          Effect.forkChild,
        )
        yield* eventually(
          Effect.sync(() => snapshots.length),
          (count) => count >= 1,
        )
        // The folder watchers open after the first snapshot: a change made before is not seen, so it is made again.
        let lastWrite = 0
        yield* eventually(
          Effect.sync(() => {
            if (Date.now() - lastWrite > 500) {
              lastWrite = Date.now()
              writeApp(join(project, ".ivin", "apps"), "second", { name: "Second", start: "x" })
            }
            return snapshots.at(-1)!.apps.length
          }),
          (count) => count === 2,
        )
        yield* client["miniApp.trust"]({ appId: id, hash: appOf(snapshots.at(-1)!, id).hash })
        yield* eventually(
          Effect.sync(() => appOf(snapshots.at(-1)!, id).trust),
          (trust) => trust === "trusted",
        )
        yield* client["miniApp.start"]({ appId: id })
        yield* eventually(
          Effect.sync(() => appOf(snapshots.at(-1)!, id).runs.length),
          (count) => count === 1,
        )
      }),
    world,
  )

  expect(snapshots[0]!.apps.map((app) => app.name)).toEqual(["Demo"])
})

test("edit mode from the project's own checkout adopts each edit as the trusted version", async () => {
  const { world, project, id } = projectWorld()
  const result = await withApps(
    (client) =>
      Effect.gen(function* () {
        yield* openProject(client, project)
        const shown = appOf(yield* listIn(client, project), id)
        yield* client["miniApp.trust"]({ appId: id, hash: shown.hash })
        const { id: sessionId } = yield* client["session.create"]({ projectPath: project })
        yield* client["miniApp.startEdit"]({ appId: id, sessionId })
        yield* spawned(world, 1)
        writeFileSync(join(id, "a.js"), "edited")
        const edited = yield* hashAfterChange(client, project, id, shown.hash)
        return { edited }
      }),
    world,
  )

  expect(result.edited).toMatchObject({ trust: "trusted", permissionsChanged: false })
})

test("attach follows the run across a stop and a later start, and output sends a reset for the new run", async () => {
  const world = newWorld()
  const id = userApp(world)
  const result = await withApps(
    (client) =>
      Effect.gen(function* () {
        const attached = yield* collectAttach(client, id)
        yield* spawned(world, 1)
        world.launcher.spawns[0]!.listeners.onData("first\n")
        const events: MiniAppOutput[] = []
        yield* client["miniApp.output"]({ appId: id }).pipe(
          Stream.runForEach((event) => Effect.sync(() => void events.push(event))),
          Effect.forkChild,
        )
        yield* eventually(
          Effect.sync(() => events.length),
          (count) => count >= 1,
        )
        yield* client["miniApp.stop"]({ appId: id })
        yield* eventually(
          Effect.sync(() => attached.states.at(-1)?.state._tag),
          (tag) => tag === "stopped",
        )
        yield* realSleep(50)
        const restartedByAttach = world.launcher.spawns.length
        yield* client["miniApp.start"]({ appId: id })
        yield* spawned(world, 2)
        yield* eventually(
          Effect.sync(() => attached.states.at(-1)?.state._tag),
          (tag) => tag === "starting",
        )
        yield* eventually(
          Effect.sync(() => events.filter((event) => event._tag === "reset").length),
          (count) => count >= 2,
        )
        return { restartedByAttach, tags: attached.states.map((run) => run.state._tag), events }
      }),
    world,
  )

  expect(result.restartedByAttach).toBe(1)
  expect(result.tags).toEqual(["starting", "stopped", "starting"])
  expect(result.events.at(-1)).toEqual({ _tag: "reset", data: "" })
})

test("a permission change in edit mode is not restarted by restart, only by startEdit", async () => {
  const { world, project, id } = projectWorld()
  const worktree = realFolder("ivin-apps-worktree-")
  const copy = copyApp(id, join(worktree, ".ivin", "apps"))
  const result = await withApps(
    (client) =>
      Effect.gen(function* () {
        yield* openProject(client, project)
        const sessionId = yield* worktreeSession(client, project, worktree)
        yield* client["miniApp.startEdit"]({ appId: id, sessionId })
        yield* spawned(world, 1)
        yield* realSleep(100)
        writeFileSync(
          join(copy, "app.json"),
          JSON.stringify({
            name: "Demo",
            start: "node demo.js",
            edit: "vite",
            permissions: { notify: ["show"] },
          }),
        )
        yield* eventually(stateOf(client, project, id, copy), (value) => value?._tag === "failed")
        const refused = yield* Effect.flip(client["miniApp.restart"]({ appId: id, folder: copy }))
        const spawnsAfterRefusal = world.launcher.spawns.length
        yield* client["miniApp.startEdit"]({ appId: id, sessionId })
        yield* spawned(world, 2)
        return { refused, spawnsAfterRefusal }
      }),
    world,
  )

  expect(result.refused).toMatchObject({ _tag: "MiniAppNotTrusted" })
  expect(result.spawnsAfterRefusal).toBe(1)
})

test("restarts counts the exits within the window and never goes past the limit", async () => {
  const world = newWorld()
  const id = userApp(world)
  const states = await withApps(
    (client) =>
      Effect.gen(function* () {
        yield* client["miniApp.start"]({ appId: id })
        for (let round = 1; round <= 3; round++) {
          yield* spawned(world, round)
          world.launcher.spawns[round - 1]!.listeners.onExit(1)
          yield* spawned(world, round + 1, "1 second")
        }
        world.launcher.spawns[3]!.listeners.onExit(1)
        return yield* eventually(
          stateOf(client, id, id),
          (value) => value?._tag === "failed",
          "1 second",
        )
      }),
    world,
  )

  expect(states).toMatchObject({ _tag: "failed", restarts: 3 })
})

test("in safe mode full trust adopts nothing and a trusted background mini-app does not start", async () => {
  const { world, project, apps } = projectWorld()
  world.db.prepare("INSERT INTO project_plugin_full_trust (project) VALUES (?)").run(project)
  writeApp(apps, "bg", { name: "Bg", start: "node bg.js", display: "background" })
  const safe = Layer.succeed(PluginSwitches)({
    safe: true,
    disabled: Effect.succeed(new Set<string>()),
    setEnabled: () => Effect.void,
    picks: Effect.succeed(new Map()),
    setPick: () => Effect.void,
  })
  const snapshot = await withApps(
    (client) =>
      Effect.gen(function* () {
        yield* openProject(client, project)
        yield* realSleep(100)
        return yield* listIn(client, project)
      }),
    world,
    safe,
  )

  expect(snapshot.apps.map((app) => app.trust)).toEqual(["new", "new"])
  expect(world.launcher.spawns).toHaveLength(0)
})

test("a trusted background mini-app starts when its project opens, unless the user stopped it", async () => {
  const { world, project, apps } = projectWorld()
  const id = writeApp(apps, "bg", { name: "Bg", start: "node bg.js", display: "background" })
  world.db.prepare("INSERT INTO project_plugin_full_trust (project) VALUES (?)").run(project)
  await withApps(
    (client) =>
      Effect.gen(function* () {
        yield* spawned(world, 0)
        yield* openProject(client, project)
        yield* spawned(world, 1)
        yield* client["miniApp.stop"]({ appId: id })
        yield* TestClock.adjust("10 seconds")
        yield* realSleep(100)
      }),
    world,
  )

  expect(world.launcher.spawns.map((spawn) => spawn.cwd)).toEqual([id])
})

test("a background mini-app starts when full trust makes it trusted", async () => {
  const { world, project, apps } = projectWorld()
  const id = writeApp(apps, "bg", { name: "Bg", start: "node bg.js", display: "background" })
  await withApps(
    (client) =>
      Effect.gen(function* () {
        yield* openProject(client, project)
        yield* listIn(client, project)
        yield* realSleep(100)
        expect(world.launcher.spawns).toHaveLength(0)
        world.db.prepare("INSERT INTO project_plugin_full_trust (project) VALUES (?)").run(project)
        yield* (yield* ProjectPluginUpdates).publish
        yield* spawned(world, 1)
      }),
    world,
  )

  expect(world.launcher.spawns.map((spawn) => spawn.cwd)).toEqual([id])
})

test("stop during the install kills it", async () => {
  const world = newWorld()
  const id = userApp(world, {}, { "package.json": "{}", "pnpm-lock.yaml": "lock" })
  world.launcher.state.installHangs = true
  await withApps(
    (client) =>
      Effect.gen(function* () {
        yield* client["miniApp.start"]({ appId: id })
        yield* eventually(stateOf(client, id, id), (value) => value?._tag === "installing")
        yield* client["miniApp.stop"]({ appId: id })
      }),
    world,
  )

  expect(world.launcher.state.installKilled).toBe(true)
  expect(world.launcher.spawns).toHaveLength(0)
})

test("archiving a session stops its edit-mode runs", async () => {
  const { world, project, id } = projectWorld()
  const worktree = realFolder("ivin-apps-worktree-")
  copyApp(id, join(worktree, ".ivin", "apps"))
  await withApps(
    (client) =>
      Effect.gen(function* () {
        yield* openProject(client, project)
        const sessionId = yield* worktreeSession(client, project, worktree)
        yield* client["miniApp.startEdit"]({ appId: id, sessionId })
        yield* spawned(world, 1)
        yield* client["session.archive"]({ sessionId })
      }),
    world,
  )

  expect(world.launcher.spawns[0]!.killed).toBe(true)
})

const editRunWithChangedPermissions = (
  client: Client,
  world: World,
  project: string,
  id: string,
  copy: string,
  sessionId: string,
) =>
  Effect.gen(function* () {
    yield* client["miniApp.startEdit"]({ appId: id, sessionId })
    yield* spawned(world, 1)
    yield* realSleep(100)
    writeFileSync(
      join(copy, "app.json"),
      JSON.stringify({
        name: "Demo",
        start: "node demo.js",
        edit: "vite",
        permissions: { notify: ["show"] },
      }),
    )
    yield* eventually(stateOf(client, project, id, copy), (value) => value?._tag === "failed")
  })

test("start and attach refuse an edit run whose permissions changed, and launch nothing", async () => {
  const { world, project, id } = projectWorld()
  const worktree = realFolder("ivin-apps-worktree-")
  const copy = copyApp(id, join(worktree, ".ivin", "apps"))
  const result = await withApps(
    (client) =>
      Effect.gen(function* () {
        yield* openProject(client, project)
        const sessionId = yield* worktreeSession(client, project, worktree)
        yield* editRunWithChangedPermissions(client, world, project, id, copy, sessionId)
        const started = yield* Effect.flip(client["miniApp.start"]({ appId: id, folder: copy }))
        const attached = yield* Effect.flip(
          client["miniApp.attach"]({ appId: id, folder: copy }).pipe(Stream.runDrain),
        )
        yield* realSleep(100)
        return { started, attached, spawns: world.launcher.spawns.length }
      }),
    world,
  )

  expect(result.started).toMatchObject({ _tag: "MiniAppNotTrusted" })
  expect(result.attached).toMatchObject({ _tag: "MiniAppNotTrusted" })
  expect(result.spawns).toBe(1)
})

test("output of a stopped run never reaches the next run's readers", async () => {
  const world = newWorld()
  const id = userApp(world)
  const events = await withApps(
    (client) =>
      Effect.gen(function* () {
        yield* client["miniApp.start"]({ appId: id })
        yield* spawned(world, 1)
        yield* client["miniApp.stop"]({ appId: id })
        yield* client["miniApp.start"]({ appId: id })
        yield* spawned(world, 2)
        const seen: MiniAppOutput[] = []
        yield* client["miniApp.output"]({ appId: id }).pipe(
          Stream.runForEach((event) => Effect.sync(() => void seen.push(event))),
          Effect.forkChild,
        )
        yield* eventually(
          Effect.sync(() => seen.length),
          (count) => count >= 1,
        )
        world.launcher.spawns[0]!.listeners.onData("old\n")
        world.launcher.spawns[1]!.listeners.onData("new\n")
        yield* eventually(
          Effect.sync(() => seen.map((event) => event.data).join("")),
          (text) => text.includes("new"),
        )
        return seen
      }),
    world,
  )

  expect(events.map((event) => event.data).join("")).not.toContain("old")
})

test("a stop reaches the readers with the output written just before it", async () => {
  const world = newWorld()
  const id = userApp(world)
  const text = await withApps(
    (client) =>
      Effect.gen(function* () {
        yield* client["miniApp.start"]({ appId: id })
        yield* spawned(world, 1)
        const seen: MiniAppOutput[] = []
        yield* client["miniApp.output"]({ appId: id }).pipe(
          Stream.runForEach((event) => Effect.sync(() => void seen.push(event))),
          Effect.forkChild,
        )
        yield* eventually(
          Effect.sync(() => seen.length),
          (count) => count >= 1,
        )
        world.launcher.spawns[0]!.listeners.onData("last words\n")
        yield* client["miniApp.stop"]({ appId: id })
        return yield* eventually(
          Effect.sync(() => seen.map((event) => event.data).join("")),
          (joined) => joined.includes("[ivin] stopped"),
        )
      }),
    world,
  )

  expect(text).toContain("last words")
})

test("a restart waits for the previous process to be killed before it spawns", async () => {
  const world = newWorld()
  const id = userApp(world)
  world.launcher.state.killGate = Effect.runSync(Deferred.make<void>())
  const result = await withApps(
    (client) =>
      Effect.gen(function* () {
        yield* client["miniApp.start"]({ appId: id })
        yield* spawned(world, 1)
        yield* client["miniApp.restart"]({ appId: id })
        yield* realSleep(150)
        const whileKilling = world.launcher.spawns.length
        yield* Deferred.succeed(world.launcher.state.killGate!, undefined)
        yield* spawned(world, 2)
        return { whileKilling, killedFirst: world.launcher.spawns[0]!.killed }
      }),
    world,
  )

  expect(result.whileKilling).toBe(1)
  expect(result.killedFirst).toBe(true)
})

test("the server's shutdown waits for the kills before it returns", async () => {
  const world = newWorld()
  const id = userApp(world)
  world.launcher.state.killDelayMs = 150
  await withApps(
    (client) =>
      Effect.gen(function* () {
        yield* client["miniApp.start"]({ appId: id })
        yield* spawned(world, 1)
      }),
    world,
  )

  expect(world.launcher.spawns[0]!.killed).toBe(true)
})

test("a tab attached before a stop holds the run another tab starts after it", async () => {
  const world = newWorld()
  const id = userApp(world)
  const killed = await withApps(
    (client) =>
      Effect.gen(function* () {
        yield* collectAttach(client, id)
        yield* spawned(world, 1)
        yield* client["miniApp.stop"]({ appId: id })
        yield* eventually(runsOf(client, id, id), (list) => list.length === 0)
        const second = yield* collectAttach(client, id)
        yield* spawned(world, 2)
        yield* Fiber.interrupt(second.fiber)
        yield* TestClock.adjust("10 seconds")
        yield* realSleep(50)
        return world.launcher.spawns[1]!.killed
      }),
    world,
  )

  expect(killed).toBe(false)
})

test("a run gets its last port again after a restart and after ivin starts again, unless the port is taken", async () => {
  const world = newWorld()
  const id = userApp(world)
  const startOnce = (spawns: number) =>
    withApps(
      (client) =>
        Effect.gen(function* () {
          yield* client["miniApp.start"]({ appId: id })
          yield* spawned(world, spawns)
        }),
      world,
    )
  await withApps(
    (client) =>
      Effect.gen(function* () {
        yield* client["miniApp.start"]({ appId: id })
        yield* spawned(world, 1)
        yield* client["miniApp.restart"]({ appId: id })
        yield* spawned(world, 2)
      }),
    world,
  )
  await startOnce(3)
  const kept = world.launcher.spawns[0]!.port
  world.launcher.state.taken.add(kept)
  await startOnce(4)

  const ports = world.launcher.spawns.map((process) => process.port)
  expect(ports.slice(0, 3)).toEqual([kept, kept, kept])
  expect(ports[3]).not.toBe(kept)
})

test("a project mini-app writes to a data folder outside its own, starts again without a trust question, and keeps it while its folder is gone", async () => {
  const { world, project, id } = projectWorld()
  const result = await withApps(
    (client) =>
      Effect.gen(function* () {
        yield* openProject(client, project)
        const shown = appOf(yield* listIn(client, project), id)
        yield* client["miniApp.trust"]({ appId: id, hash: shown.hash })
        yield* client["miniApp.start"]({ appId: id })
        yield* spawned(world, 1)
        const dataDir = world.launcher.spawns[0]!.env["IVIN_APP_DATA_DIR"]!
        writeFileSync(join(dataDir, "notes.json"), "[]")
        yield* client["miniApp.stop"]({ appId: id })
        const again = yield* client["miniApp.start"]({ appId: id })
        yield* spawned(world, 2)
        const trust = appOf(yield* listIn(client, project), id).trust
        yield* client["miniApp.stop"]({ appId: id })
        rmSync(id, { recursive: true })
        // A folder that comes back after a branch switch finds its data: removal waits a week.
        const marked = yield* eventually(
          Effect.sync(() => existsSync(join(dataDir, "..", "gone"))),
          (gone) => gone,
          "1 hour",
        )
        return { dataDir, again, trust, marked, kept: existsSync(join(dataDir, "notes.json")) }
      }),
    world,
  )

  expect(result.dataDir.startsWith(`${id}/`)).toBe(false)
  expect(result.dataDir.startsWith(`${world.home}/`)).toBe(true)
  expect(result.again.state._tag).toBe("starting")
  expect(result.trust).toBe("trusted")
  expect(world.launcher.spawns[1]!.env["IVIN_APP_DATA_DIR"]).toBe(result.dataDir)
  expect(result.marked).toBe(true)
  expect(result.kept).toBe(true)
})

test("a workspace project's mini-apps sit next to its .code-workspace file, where its sessions make and edit them", async () => {
  const world = newWorld(newDatabase({ trusted: true }))
  const parent = realFolder("ivin-apps-workspace-")
  const api = join(parent, "api")
  mkdirSync(join(api, ".git"), { recursive: true })
  const workspace = join(parent, "both.code-workspace")
  writeFileSync(workspace, JSON.stringify({ folders: [{ path: "api" }] }))
  const apps = join(parent, ".ivin", "apps")
  const id = writeApp(apps, "demo", { name: "Demo", start: "node demo.js", edit: "vite" })
  const worktree = realFolder("ivin-apps-worktree-")
  const result = await withApps(
    (client) =>
      Effect.gen(function* () {
        yield* openProject(client, workspace)
        const listed = yield* listIn(client, parent)
        const store = yield* SessionStore
        const inMember = (yield* client["session.create"]({ projectPath: workspace })).id
        yield* store.setWorkingFolder(inMember, api, null, false)
        const inWorktree = (yield* client["session.create"]({ projectPath: workspace })).id
        yield* store.setWorkingFolder(inWorktree, worktree, "feature", true)
        return {
          listed,
          listedFromMember: yield* listIn(client, join(api, "src")),
          memberApps: yield* client["miniApp.appsFolder"]({ folder: join(api, "src") }),
          worktreeApps: yield* client["miniApp.appsFolder"]({ folder: worktree }),
          outside: yield* client["miniApp.appsFolder"]({ folder: realFolder("ivin-apps-other-") }),
          beside: yield* client["miniApp.appsFolder"]({ folder: join(parent, "other") }),
          edit: yield* client["miniApp.startEdit"]({ appId: id, sessionId: inMember }),
        }
      }),
    world,
  )

  expect(appOf(result.listed, id)).toMatchObject({ scope: "project", projectPath: workspace })
  expect(result.listedFromMember.apps.map((app) => app.id)).toContain(id)
  expect(result.memberApps).toBe(apps)
  expect(result.worktreeApps).toBe(join(worktree, ".ivin", "apps"))
  expect(result.outside).toBeNull()
  expect(result.beside).toBeNull()
  expect(result.edit.folder).toBe(id)
})
