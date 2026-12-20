import { type LanguageServerEvent, LanguageServerRpcs } from "@ivin/contracts/language-server"
import { ProjectRpcs } from "@ivin/contracts/project"
import { SessionRpcs } from "@ivin/contracts/session"
import { TabRpcs } from "@ivin/contracts/tab"
import { Effect, Fiber, Layer, type Scope, Stream } from "effect"
import { TestClock } from "effect/testing"
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  mkdtempSync,
  realpathSync,
  unlinkSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { expect, test, vi } from "vitest"
import { BundledTsgoFolder } from "../modules/language-server/adapters/fs-tsgo-finder.ts"
import { ProjectTerminals } from "../modules/project/usecases/project-terminals.ts"
import { SessionTerminals } from "../modules/session/usecases/session-terminals.ts"
import { OpenTerminals } from "../modules/worktree/usecases/open-terminals.ts"
import { layerFileOnlyServices } from "./handlers/file.ts"
import { languageServerHandlers, layerLanguageServerServices } from "./handlers/language-server.ts"
import { layerProjectServices, projectHandlers } from "./handlers/project.ts"
import { layerSessionAdapters, sessionHandlers } from "./handlers/session.ts"
import { layerSettingServices } from "./handlers/setting.ts"
import { layerTabCore, tabHandlers } from "./handlers/tab.ts"
import { layerWorktreeServices } from "./handlers/worktree.ts"
import { type ClientOf, newDatabase, testServerFor } from "./test-server.ts"
import { until } from "./test-waits.ts"

const LanguageServerTestRpcs = LanguageServerRpcs.merge(ProjectRpcs, SessionRpcs, TabRpcs)
type Client = ClientOf<typeof LanguageServerTestRpcs>
const layerServices = layerTabCore().pipe(
  Layer.provideMerge(layerLanguageServerServices),
  Layer.provideMerge(layerFileOnlyServices),
  Layer.provideMerge(
    Layer.mergeAll(
      layerSessionAdapters,
      layerWorktreeServices,
      layerSettingServices,
      Layer.succeed(SessionTerminals)({
        closeAll: () => Effect.void,
        closeOutside: () => Effect.void,
      }),
      Layer.succeed(OpenTerminals)({ isOpenIn: () => Effect.succeed(false) }),
      Layer.succeed(ProjectTerminals)({ closeAll: () => Effect.void }),
    ),
  ),
  Layer.provideMerge(layerProjectServices),
)
const { makeClient, serverLayer } = testServerFor(
  LanguageServerTestRpcs,
  Layer.mergeAll(languageServerHandlers, projectHandlers, sessionHandlers, tabHandlers),
  layerServices,
)

// Real child processes: a test takes about a second alone, and the whole suite slows it down.
vi.setConfig({ testTimeout: 30_000 })

// Answers each request with its pid and folder, reports each notification, and exits on `crash`.
// Each start is recorded in `<folder>.starts`.
const FAKE_TSGO = `#!/usr/bin/env node
require("node:fs").appendFileSync(process.cwd() + ".starts", process.pid + "\\n")
let pending = Buffer.alloc(0)
const send = (message) => {
  const body = Buffer.from(JSON.stringify(message))
  process.stdout.write(Buffer.concat([Buffer.from("Content-Length: " + body.length + "\\r\\n\\r\\n"), body]))
}
process.stdin.on("data", (chunk) => {
  pending = Buffer.concat([pending, chunk])
  for (;;) {
    const end = pending.indexOf("\\r\\n\\r\\n")
    if (end === -1) return
    const length = Number(/Content-Length: (\\d+)/.exec(pending.subarray(0, end).toString())[1])
    if (pending.length < end + 4 + length) return
    const message = JSON.parse(pending.subarray(end + 4, end + 4 + length).toString())
    pending = pending.subarray(end + 4 + length)
    if (message.method === "crash") process.exit(1)
    if (message.id === undefined) send({ jsonrpc: "2.0", method: "fake/saw", params: message })
    else send({ jsonrpc: "2.0", id: message.id, result: { pid: process.pid, cwd: process.cwd() } })
  }
})
`

const suffix = `${process.platform}-${process.arch}`

const newRepository = ({
  tsgo = true,
  packageJson = {},
  at,
}: { tsgo?: boolean; packageJson?: object; at?: string } = {}) => {
  const root = at ?? realpathSync(mkdtempSync(join(tmpdir(), "ivin-lsp-")))
  mkdirSync(join(root, ".git"), { recursive: true })
  writeFileSync(join(root, "package.json"), JSON.stringify(packageJson))
  if (tsgo) {
    const folder = join(root, "node_modules", "@typescript", `native-preview-${suffix}`)
    mkdirSync(join(folder, "lib"), { recursive: true })
    writeFileSync(join(folder, "package.json"), JSON.stringify({ version: "7.0.0-fake" }))
    writeFileSync(join(folder, "lib", "tsgo"), FAKE_TSGO)
    chmodSync(join(folder, "lib", "tsgo"), 0o755)
  }
  return root
}

const withServer = <A, E>(
  use: (client: Client) => Effect.Effect<A, E, Scope.Scope | TestClock.TestClock>,
  {
    db = newDatabase(),
    bundled = null,
  }: { db?: ReturnType<typeof newDatabase>; bundled?: string | null } = {},
) =>
  Effect.runPromise(
    makeClient().pipe(
      Effect.flatMap(use),
      Effect.provide(
        serverLayer({
          db,
          services: layerServices.pipe(
            Layer.provideMerge(Layer.succeed(BundledTsgoFolder)(bundled)),
          ),
        }),
      ),
      Effect.provide(TestClock.layer()),
      Effect.scoped,
    ),
  )

const resolveIn = (client: Client, folder: string, path = "src/a.ts") =>
  Effect.gen(function* () {
    yield* client["project.open"]({ path: folder })
    const { id } = yield* client["session.create"]({ projectPath: folder })
    yield* client["tab.open"]({ sessionId: id })
    return yield* client["languageServer.resolve"]({ sessionId: id, path })
  })

const serverOf = (client: Client, folder: string) =>
  Effect.gen(function* () {
    const resolution = yield* resolveIn(client, folder)
    if (resolution._tag !== "server") throw new Error(`no server: ${JSON.stringify(resolution)}`)
    return resolution.serverId
  })

const listen = (client: Client, serverId: string) =>
  Effect.gen(function* () {
    const events: LanguageServerEvent[] = []
    const fiber = yield* client["languageServer.messages"]({ serverId }).pipe(
      Stream.runForEach((event) => Effect.sync(() => void events.push(event))),
      Effect.forkChild,
    )
    return { events, fiber }
  })

const request = (id: number, method = "initialize") =>
  JSON.stringify({ jsonrpc: "2.0", id, method })

const answers = (events: readonly LanguageServerEvent[]) =>
  events.flatMap((event) =>
    event._tag === "message"
      ? [JSON.parse(event.data) as { result?: { pid: number; cwd: string } }]
      : [],
  )

// Asks until the process is up and answers; what is sent before it runs is dropped.
const pidOf = (client: Client, serverId: string, events: readonly LanguageServerEvent[]) =>
  Effect.gen(function* () {
    const before = answers(events).length
    const found = yield* until(
      client["languageServer.send"]({ serverId, data: request(1) }).pipe(
        Effect.map(() => answers(events)),
        Effect.orDie,
      ),
      (all) => all.length > before,
    )
    return found[before]!.result!
  })

const alive = (pid: number) => {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

const exited = (events: readonly LanguageServerEvent[]) =>
  events.find((event) => event._tag === "exited")

test("messages starts the hoisted tsgo in its root and relays its answers", async () => {
  const repository = newRepository()
  const result = await withServer((client) =>
    Effect.gen(function* () {
      const resolution = yield* resolveIn(client, repository)
      const id = resolution._tag === "server" ? resolution.serverId : ""
      const { events } = yield* listen(client, id)
      return { resolution, run: yield* pidOf(client, id, events) }
    }),
  )

  expect(result.resolution).toEqual({
    _tag: "server",
    serverId: repository,
    root: repository,
    bundledVersion: null,
  })
  expect(result.run.cwd).toBe(repository)
})

test("two subscribers of one server share a single process", async () => {
  const repository = newRepository()
  const pids = await withServer((client) =>
    Effect.gen(function* () {
      const serverId = yield* serverOf(client, repository)
      const first = yield* listen(client, serverId)
      const second = yield* listen(client, serverId)
      const pid = (yield* pidOf(client, serverId, first.events)).pid
      yield* until(
        Effect.sync(() => answers(second.events)),
        (all) => all.length > 0,
      )
      return [pid, answers(second.events)[0]!.result!.pid]
    }),
  )

  expect(pids[0]).toBe(pids[1])
})

test("a client that connects to an initialized process gets a new one, which answers its own initialize", async () => {
  const repository = newRepository()
  const result = await withServer((client) =>
    Effect.gen(function* () {
      const serverId = yield* serverOf(client, repository)
      const before = yield* listen(client, serverId)
      const first = (yield* pidOf(client, serverId, before.events)).pid
      // The window reloads: its client is gone, and a new one connects.
      yield* Fiber.interrupt(before.fiber)
      const after = yield* listen(client, serverId)
      const second = (yield* pidOf(client, serverId, after.events)).pid
      const firstAlive = yield* until(
        Effect.sync(() => alive(first)),
        (running) => !running,
      )
      return { first, second, firstAlive }
    }),
  )

  expect(result.second).not.toBe(result.first)
  expect(result.firstAlive).toBe(false)
})

test("the process stops 60 seconds after the last view goes off screen, and never while one is on", async () => {
  const repository = newRepository()
  const result = await withServer((client) =>
    Effect.gen(function* () {
      const serverId = yield* serverOf(client, repository)
      yield* client["languageServer.show"]({ serverId, viewId: "a", shown: true })
      yield* client["languageServer.show"]({ serverId, viewId: "b", shown: true })
      const { events } = yield* listen(client, serverId)
      const { pid } = yield* pidOf(client, serverId, events)
      yield* TestClock.adjust("10 minutes")
      const whileShown = alive(pid)
      yield* client["languageServer.show"]({ serverId, viewId: "a", shown: false })
      yield* TestClock.adjust("10 minutes")
      const whileOneShown = alive(pid)
      yield* client["languageServer.show"]({ serverId, viewId: "b", shown: false })
      yield* TestClock.adjust("59 seconds")
      const early = alive(pid)
      yield* TestClock.adjust("1 second")
      yield* until(
        Effect.sync(() => alive(pid)),
        (running) => !running,
      )
      return { whileShown, whileOneShown, early, event: exited(events) }
    }),
  )

  expect(result).toMatchObject({
    whileShown: true,
    whileOneShown: true,
    early: true,
    event: { _tag: "exited", reason: "idle" },
  })
})

test("a view that comes back within the 60 seconds keeps the process", async () => {
  const repository = newRepository()
  const alivePid = await withServer((client) =>
    Effect.gen(function* () {
      const serverId = yield* serverOf(client, repository)
      yield* client["languageServer.show"]({ serverId, viewId: "a", shown: true })
      const { events } = yield* listen(client, serverId)
      const { pid } = yield* pidOf(client, serverId, events)
      yield* client["languageServer.show"]({ serverId, viewId: "a", shown: false })
      yield* TestClock.adjust("50 seconds")
      yield* client["languageServer.show"]({ serverId, viewId: "a", shown: true })
      yield* TestClock.adjust("10 minutes")
      return alive(pid)
    }),
  )

  expect(alivePid).toBe(true)
})

test("starting a third process stops the least recently used one with no view on screen", async () => {
  const repositories = [newRepository(), newRepository(), newRepository()]
  const result = await withServer((client) =>
    Effect.gen(function* () {
      const started: { serverId: string; events: LanguageServerEvent[]; pid: number }[] = []
      for (const repository of repositories.slice(0, 2)) {
        const serverId = yield* serverOf(client, repository)
        const listener = yield* listen(client, serverId)
        const { pid } = yield* pidOf(client, serverId, listener.events)
        started.push({ serverId, ...listener, pid })
        yield* TestClock.adjust("1 second")
      }
      // The oldest has a view on screen, so the next oldest goes.
      yield* client["languageServer.show"]({
        serverId: started[0]!.serverId,
        viewId: "v",
        shown: true,
      })
      const third = yield* serverOf(client, repositories[2]!)
      const listener = yield* listen(client, third)
      yield* pidOf(client, third, listener.events)
      yield* until(
        Effect.sync(() => alive(started[1]!.pid)),
        (running) => !running,
      )
      return {
        events: started.map(({ events }) => exited(events)),
        alive: started.map(({ pid }) => alive(pid)),
      }
    }),
  )

  expect(result.alive).toEqual([true, false])
  expect(result.events[1]).toEqual({ _tag: "exited", reason: "evicted" })
})

test("closing the tab of the last session that used a process stops it at once and forgets it", async () => {
  const repository = newRepository()
  const result = await withServer((client) =>
    Effect.gen(function* () {
      yield* client["project.open"]({ path: repository })
      const sessions: string[] = []
      for (let index = 0; index < 2; index++) {
        const { id } = yield* client["session.create"]({ projectPath: repository })
        yield* client["tab.open"]({ sessionId: id })
        yield* client["languageServer.resolve"]({ sessionId: id, path: "src/a.ts" })
        sessions.push(id)
      }
      yield* client["languageServer.show"]({ serverId: repository, viewId: "v", shown: true })
      const { events } = yield* listen(client, repository)
      const { pid } = yield* pidOf(client, repository, events)
      yield* client["tab.close"]({ sessionId: sessions[0]! })
      const afterFirst = alive(pid)
      yield* client["tab.close"]({ sessionId: sessions[1]! })
      const event = yield* until(
        Effect.sync(() => exited(events)),
        (found) => found !== undefined,
      )
      yield* until(
        Effect.sync(() => alive(pid)),
        (running) => !running,
      )
      const forgotten = yield* client["languageServer.send"]({
        serverId: repository,
        data: request(2),
      }).pipe(Effect.flip)
      return { afterFirst, event, forgotten: forgotten._tag }
    }),
  )

  expect(result).toEqual({
    afterFirst: true,
    event: { _tag: "exited", reason: "idle" },
    forgotten: "LanguageServerNotFound",
  })
})

test("closing a project stops the processes of its sessions at once", async () => {
  const repository = newRepository()
  const result = await withServer((client) =>
    Effect.gen(function* () {
      const serverId = yield* serverOf(client, repository)
      const { events } = yield* listen(client, serverId)
      const { pid } = yield* pidOf(client, serverId, events)
      yield* client["project.close"]({ path: repository })
      const event = yield* until(
        Effect.sync(() => exited(events)),
        (found) => found !== undefined,
      )
      yield* until(
        Effect.sync(() => alive(pid)),
        (running) => !running,
      )
      return event
    }),
  )

  expect(result).toEqual({ _tag: "exited", reason: "idle" })
})

test("after 3 exits in 5 minutes it gives up until resolve clears the count", async () => {
  const repository = newRepository()
  const result = await withServer((client) =>
    Effect.gen(function* () {
      const serverId = yield* serverOf(client, repository)
      const crashes: (LanguageServerEvent | undefined)[] = []
      for (let round = 0; round < 3; round++) {
        const { events } = yield* listen(client, serverId)
        yield* pidOf(client, serverId, events)
        yield* client["languageServer.send"]({ serverId, data: request(2, "crash") })
        yield* until(
          Effect.sync(() => exited(events)),
          (event) => event !== undefined,
        )
        crashes.push(exited(events))
      }
      const refused = yield* listen(client, serverId)
      yield* until(
        Effect.sync(() => refused.events.length),
        (count) => count > 0,
      )
      yield* serverOf(client, repository)
      const again = yield* listen(client, serverId)
      yield* pidOf(client, serverId, again.events)
      return { crashes, refused: refused.events }
    }),
  )

  expect(result.crashes).toEqual(Array(3).fill({ _tag: "exited", reason: "crashed" }))
  expect(result.refused).toEqual([{ _tag: "gave-up" }])
})

test("an untrusted project resolves to unavailable, with nothing started", async () => {
  const repository = newRepository()
  const db = newDatabase()
  const resolution = await withServer(
    (client) =>
      Effect.gen(function* () {
        yield* client["project.open"]({ path: repository })
        const { id } = yield* client["session.create"]({ projectPath: repository })
        db.prepare("DELETE FROM trusted_projects").run()
        return yield* client["languageServer.resolve"]({
          sessionId: id,
          path: "src/a.ts",
        })
      }),
    { db },
  )

  expect(resolution).toEqual({ _tag: "unavailable", reason: "untrusted" })
})

test("a file of a workspace's trusted folder gets its repository's tsgo, though the folder above is not trusted", async () => {
  const parent = realpathSync(mkdtempSync(join(tmpdir(), "ivin-lsp-workspace-")))
  const api = newRepository({ at: join(parent, "api") })
  newRepository({ at: join(parent, "web") })
  const workspace = join(parent, "both.code-workspace")
  writeFileSync(workspace, JSON.stringify({ folders: [{ path: "api" }, { path: "web" }] }))
  const resolution = await withServer(
    (client) =>
      Effect.gen(function* () {
        yield* client["project.open"]({ path: workspace, trust: true })
        const { id } = yield* client["session.create"]({ projectPath: workspace })
        return yield* client["languageServer.resolve"]({ sessionId: id, path: "api/src/a.ts" })
      }),
    { db: newDatabase({ trusted: false }) },
  )

  expect(resolution).toEqual({ _tag: "server", serverId: api, root: api, bundledVersion: null })
})

const newBundled = () => {
  const folder = mkdtempSync(join(tmpdir(), "ivin-lsp-bundled-"))
  mkdirSync(join(folder, "lib"), { recursive: true })
  writeFileSync(join(folder, "package.json"), JSON.stringify({ version: "7.0.2-bundled" }))
  writeFileSync(join(folder, "lib", "tsc"), FAKE_TSGO)
  chmodSync(join(folder, "lib", "tsc"), 0o755)
  return folder
}

test("a repository with no tsgo installed runs ivin's own, whatever TypeScript it declares", async () => {
  const bundled = newBundled()
  const [declared, undeclared] = [
    newRepository({ tsgo: false, packageJson: { devDependencies: { typescript: "5" } } }),
    newRepository({ tsgo: false }),
  ]
  const [five, none] = await Promise.all([
    withServer((client) => resolveIn(client, declared), { bundled }),
    withServer((client) => resolveIn(client, undeclared), { bundled }),
  ])

  expect(five).toEqual({
    _tag: "server",
    serverId: declared,
    root: declared,
    bundledVersion: "7.0.2-bundled",
  })
  expect(none).toMatchObject({ _tag: "server", bundledVersion: "7.0.2-bundled" })
})

test("a tsgo installed while ivin's runs changes nothing until the process stops", async () => {
  const repository = newRepository({ tsgo: false })
  const installed = newRepository()
  const resolution = await withServer(
    (client) =>
      Effect.gen(function* () {
        const serverId = yield* serverOf(client, repository)
        const { events } = yield* listen(client, serverId)
        yield* pidOf(client, serverId, events)
        cpSync(join(installed, "node_modules"), join(repository, "node_modules"), {
          recursive: true,
        })
        return yield* resolveIn(client, repository)
      }),
    { bundled: newBundled() },
  )

  expect(resolution).toMatchObject({ _tag: "server", bundledVersion: "7.0.2-bundled" })
})

test("a repository's own tsgo wins over ivin's, and an app without one has none to give", async () => {
  const own = newRepository()
  const bare = newRepository({ tsgo: false })
  const [withOwn, without] = await Promise.all([
    withServer((client) => resolveIn(client, own), { bundled: newBundled() }),
    withServer((client) => resolveIn(client, bare)),
  ])

  expect(withOwn).toEqual({ _tag: "server", serverId: own, root: own, bundledVersion: null })
  expect(without).toEqual({ _tag: "unavailable", reason: "none" })
})

test("files changed on disk reach a running process as watched-file changes", async () => {
  const repository = newRepository()
  const saw = await Effect.runPromise(
    makeClient().pipe(
      Effect.flatMap((client) =>
        Effect.gen(function* () {
          const serverId = yield* serverOf(client, repository)
          const { events, fiber } = yield* listen(client, serverId)
          yield* pidOf(client, serverId, events)
          // The watcher opens after the first answer; write until the change is seen.
          const file = join(repository, "changed.ts")
          const seen = yield* until(
            Effect.sync(() => {
              writeFileSync(file, `${Date.now()}`)
              return events.flatMap((event) =>
                event._tag === "message" ? [JSON.parse(event.data)] : [],
              )
            }),
            (all) => all.some((message) => message.method === "fake/saw"),
          )
          yield* Fiber.interrupt(fiber)
          return seen.find((message) => message.method === "fake/saw")
        }),
      ),
      Effect.provide(serverLayer({ db: newDatabase() })),
      Effect.scoped,
    ),
  )

  expect(saw.params).toMatchObject({
    method: "workspace/didChangeWatchedFiles",
    params: { changes: [{ uri: expect.stringContaining("changed.ts"), type: 2 }] },
  })
})

const starts = (repository: string) => {
  const log = `${repository}.starts`
  return existsSync(log) ? readFileSync(log, "utf8").split("\n").filter(Boolean).length : 0
}

test("a message sent while no process runs starts it, so the first one is not dropped", async () => {
  const repository = newRepository()
  const startsAfterCrash = await withServer((client) =>
    Effect.gen(function* () {
      const serverId = yield* serverOf(client, repository)
      const { events } = yield* listen(client, serverId)
      yield* pidOf(client, serverId, events)
      yield* client["languageServer.send"]({ serverId, data: request(2, "crash") })
      yield* until(
        Effect.sync(() => exited(events)),
        (event) => event !== undefined,
      )

      yield* client["languageServer.send"]({ serverId, data: request(3) })

      return yield* until(
        Effect.sync(() => starts(repository)),
        (count) => count >= 2,
      )
    }),
  )

  expect(startsAfterCrash).toBe(2)
})

test("a message sent to a server that gave up starts nothing", async () => {
  const repository = newRepository()
  const count = await withServer((client) =>
    Effect.gen(function* () {
      const serverId = yield* serverOf(client, repository)
      for (let round = 0; round < 3; round++) {
        const { events } = yield* listen(client, serverId)
        yield* pidOf(client, serverId, events)
        yield* client["languageServer.send"]({ serverId, data: request(2, "crash") })
        yield* until(
          Effect.sync(() => exited(events)),
          (event) => event !== undefined,
        )
      }
      yield* client["languageServer.send"]({ serverId, data: request(3) })
      yield* Effect.promise(() => new Promise((resolve) => setTimeout(resolve, 500)))
      return starts(repository)
    }),
  )

  expect(count).toBe(3)
})

test("a file deleted on disk reaches a running process as a deleted watched file", async () => {
  const repository = newRepository()
  const file = join(repository, "gone.ts")
  const types = await Effect.runPromise(
    makeClient().pipe(
      Effect.flatMap((client) =>
        Effect.gen(function* () {
          const serverId = yield* serverOf(client, repository)
          const { events, fiber } = yield* listen(client, serverId)
          yield* pidOf(client, serverId, events)
          const typesOf = () =>
            events.flatMap((event) =>
              event._tag === "message"
                ? (JSON.parse(event.data).params?.params?.changes ?? [])
                    .filter((change: { uri: string }) => change.uri.endsWith("gone.ts"))
                    .map((change: { type: number }) => change.type)
                : [],
            )
          yield* until(
            Effect.sync(() => {
              writeFileSync(file, `${Date.now()}`)
              return typesOf()
            }),
            (all) => all.length > 0,
          )
          const deleted = yield* until(
            Effect.sync(() => {
              try {
                unlinkSync(file)
              } catch {}
              return typesOf()
            }),
            (all) => all.includes(3),
          )
          yield* Fiber.interrupt(fiber)
          return deleted
        }),
      ),
      Effect.provide(serverLayer({ db: newDatabase() })),
      Effect.scoped,
    ),
  )

  expect(types).toContain(3)
})
