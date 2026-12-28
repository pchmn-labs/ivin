import {
  type IvinApp,
  type IvinTheme,
  type Json,
  IvinError,
  NOT_IN_IVIN,
  connectToIvin,
} from "@ivin/app"
import { AnnotationRpcs } from "@ivin/contracts/annotation"
import { MiniAppRpcs, type MiniAppWindowRequest } from "@ivin/contracts/mini-app"
import { CallFailed, callNotFound, PluginRpcs } from "@ivin/contracts/plugin"
import { ProjectRpcs } from "@ivin/contracts/project"
import { SessionRpcs } from "@ivin/contracts/session"
import { TabRpcs } from "@ivin/contracts/tab"
import { TranscriptRpcs } from "@ivin/contracts/transcript"
import type { ScriptedElement } from "@ivin/harness"
import { Effect, Fiber, Layer, type Scope, Stream } from "effect"
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs"
import { connect } from "node:net"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { createInterface } from "node:readline"
import { afterAll, expect, test, vi } from "vitest"
import { layerFsMiniAppFiles } from "../modules/mini-app/adapters/fs-mini-app-files.ts"
import { layerUnixMiniAppSockets } from "../modules/mini-app/adapters/unix-mini-app-sockets.ts"
import { MiniAppCallTimeout } from "../modules/mini-app/usecases/mini-app-channels.ts"
import {
  MiniAppLauncher,
  type MiniAppLauncherService,
} from "../modules/mini-app/usecases/mini-app-launcher.ts"
import { PluginBridge } from "../modules/plugin/usecases/plugin-bridge.ts"
import { annotationHandlers } from "./handlers/annotation.ts"
import { layerMiniAppServices as layerServices, miniAppHandlers } from "./handlers/mini-app.ts"
import { pluginHandlers } from "./handlers/plugin.ts"
import { projectHandlers } from "./handlers/project.ts"
import { sessionHandlers } from "./handlers/session.ts"
import { tabHandlers } from "./handlers/tab.ts"
import { transcriptHandlers } from "./handlers/transcript.ts"
import { idle, itemsOf, running, sessionOf } from "./test-scripts.ts"
import { type ClientOf, testServerFor } from "./test-server.ts"
import { until as waitUntil } from "./test-waits.ts"

const MiniAppChannelRpcs = MiniAppRpcs.merge(
  AnnotationRpcs,
  PluginRpcs,
  ProjectRpcs,
  SessionRpcs,
  TabRpcs,
  TranscriptRpcs,
)
type Client = ClientOf<typeof MiniAppChannelRpcs>
const { makeClient, serverLayer } = testServerFor(
  MiniAppChannelRpcs,
  Layer.mergeAll(
    annotationHandlers,
    miniAppHandlers,
    pluginHandlers,
    projectHandlers,
    sessionHandlers,
    tabHandlers,
    transcriptHandlers,
  ),
  layerServices,
)

// The contract between `@ivin/app` and the server: the real SDK on a real unix socket.
vi.setConfig({ testTimeout: 15_000 })

const madeFolders: string[] = []
afterAll(() => {
  for (const made of madeFolders) rmSync(made, { recursive: true, force: true })
})
const realFolder = (prefix: string) => {
  const made = realpathSync(mkdtempSync(join(tmpdir(), prefix)))
  madeFolders.push(made)
  return made
}

// The process is never spawned: the test plays it with the environment ivin gave it.
const newLauncher = () => {
  const envs: Record<string, string>[] = []
  const service: MiniAppLauncherService = {
    spawn: (_command, _cwd, _port, _listeners, env) =>
      Effect.sync(() => {
        envs.push({ ...env })
        return { kill: Effect.void }
      }),
    freePort: () => Effect.succeed(41_500),
    portAccepts: () => Effect.succeed(true),
    install: () => Effect.succeed({ done: Effect.succeed(true), kill: Effect.void }),
  }
  return { service, envs }
}

interface World {
  readonly home: string
  readonly launcher: ReturnType<typeof newLauncher>
  readonly appId: string
}

const newWorld = (manifest: object): World => {
  const home = realFolder("ivin-ch-")
  const folder = join(home, "apps", "demo")
  mkdirSync(folder, { recursive: true })
  writeFileSync(join(folder, "app.json"), JSON.stringify({ name: "Demo", start: "x", ...manifest }))
  return { home, launcher: newLauncher(), appId: folder }
}

const withChannel = <A, E>(
  world: World,
  use: (
    client: Client,
    env: Record<string, string>,
  ) => Effect.Effect<A, E, Scope.Scope | PluginBridge>,
  options: {
    readonly turns?: ReadonlyArray<ReadonlyArray<ScriptedElement>>
    // Starts nothing when false: the test starts its runs itself.
    readonly start?: boolean
  } = {},
) =>
  Effect.runPromise(
    Effect.gen(function* () {
      const client = yield* makeClient()
      if (options.start === false) return yield* use(client, {})
      yield* client["miniApp.start"]({ appId: world.appId })
      const env = yield* Effect.promise(() => until(() => world.launcher.envs[0]))
      return yield* use(client, env)
    }).pipe(
      Effect.provide(
        serverLayer({
          ...(options.turns !== undefined && { turns: options.turns }),
          services: layerServices.pipe(
            Layer.provideMerge(
              Layer.mergeAll(
                Layer.succeed(MiniAppLauncher)(world.launcher.service),
                layerFsMiniAppFiles(world.home),
                layerUnixMiniAppSockets(world.home),
                Layer.succeed(MiniAppCallTimeout)("300 millis"),
              ),
            ),
          ),
        }),
      ),
      Effect.scoped,
    ),
  )

const until = async <A>(
  read: () => A | undefined | Promise<A | undefined>,
  ms = 5000,
): Promise<A> => {
  const end = Date.now() + ms
  for (;;) {
    const value = await read()
    if (value !== undefined) return value
    if (Date.now() > end) throw new Error("timed out")
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
}

const promise = <A>(run: () => Promise<A>) => Effect.promise(run)

const refusal = (run: () => Promise<unknown>) =>
  promise(() =>
    run().then(
      () => null,
      (error: unknown) => error as IvinError,
    ),
  )

const connected = (
  env: Record<string, string>,
  use: (app: IvinApp) => Promise<void> = async () => {},
) =>
  Effect.acquireRelease(
    promise(async () => {
      const app = connectToIvin(env)
      await use(app)
      return app
    }),
    (app) => Effect.sync(() => app.close()),
  )

// Follows the window's feed as the window does.
const followWindow = (client: Client) =>
  Effect.gen(function* () {
    const seen: MiniAppWindowRequest[] = []
    yield* client["miniApp.windowRequests"]().pipe(
      Stream.runForEach((request) => Effect.sync(() => void seen.push(request))),
      Effect.forkScoped,
    )
    return seen
  })

test("without IVIN_APP_SOCKET the SDK connects to nothing and its calls reject", async () => {
  const app = connectToIvin({})
  expect(app.insideIvin).toBe(false)
  await expect(app.notify("hi")).rejects.toMatchObject({ code: NOT_IN_IVIN })
})

test("a wrong token is refused with a clear error", async () => {
  const world = newWorld({ permissions: { notify: ["show"] } })
  const error = await withChannel(world, (_client, env) =>
    Effect.scoped(
      Effect.gen(function* () {
        const app = yield* connected({ ...env, IVIN_APP_TOKEN: "wrong" })
        return yield* refusal(() => app.notify("hi"))
      }),
    ),
  )
  expect(error).toBeInstanceOf(IvinError)
  expect(error?.message).toContain("Wrong token")
})

test("a call of each group whose permission app.json does not declare is refused with a clear error", async () => {
  const world = newWorld({ permissions: { notify: ["show"] } })
  const target = { _tag: "project", projectPath: "/p" } as const
  const errors = await withChannel(world, (_client, env) =>
    Effect.scoped(
      Effect.gen(function* () {
        const app = yield* connected(env)
        const calls: ReadonlyArray<() => Promise<unknown>> = [
          () => app.proposeToComposer("x"),
          () => app.sessions.list(),
          () => app.sessions.send("s", "x"),
          () => app.sessions.create({ text: "x" }),
          () => app.transcript.getEvent("e"),
          () => app.transcript.listEvents("s"),
          () => app.annotations.list(target),
          () => app.annotations.add(target, { kind: "k", data: null }),
          () => app.approvals.request("s", { title: "t", choices: [{ id: "a", label: "A" }] }),
          () => app.methods.call("x"),
        ]
        const refused: Array<{ code: number; message: string } | null> = []
        for (const call of calls) {
          const error = yield* refusal(call)
          refused.push(error === null ? null : { code: error.code, message: error.message })
        }
        return refused
      }),
    ),
  )
  expect(errors.every((error) => error?.code === -32003)).toBe(true)
  expect(errors.map((error) => error?.message)).toEqual([
    'composer.propose needs "propose" in permissions.composer of app.json.',
    'sessions.list needs "read" in permissions.sessions of app.json.',
    'sessions.send needs "send" in permissions.sessions of app.json.',
    'sessions.create needs "create" in permissions.sessions of app.json.',
    'transcript.getEvent needs "read" in permissions.transcript of app.json.',
    'transcript.listEvents needs "read" in permissions.transcript of app.json.',
    'annotations.list needs "read" in permissions.annotations of app.json.',
    'annotations.add needs "write" in permissions.annotations of app.json.',
    'approvals.request needs "request" in permissions.approvals of app.json.',
    'methods.call needs "call" in permissions.methods of app.json.',
  ])
})

test("notify and composer.propose reach the window, the proposal in a session of the project", async () => {
  const world = newWorld({
    permissions: { notify: ["show"], composer: ["propose"], sessions: ["read"] },
  })
  const project = realFolder("ivin-ch-project-")
  const result = await withChannel(world, (client, env) =>
    Effect.scoped(
      Effect.gen(function* () {
        yield* client["project.open"]({ path: project })
        const { id } = yield* client["session.create"]({ projectPath: project })
        const seen = yield* followWindow(client)
        const app = yield* connected(env)
        // The window's subscription opens a moment after the fork.
        yield* promise(() =>
          until(
            async () =>
              (await app.notify("Build done").then(
                () => true,
                () => false,
              )) || undefined,
          ),
        )
        const proposed = yield* promise(() => app.proposeToComposer("Look at these logs"))
        const sessions = yield* promise(() => app.sessions.list())
        yield* promise(() => until(() => (seen.length >= 2 ? true : undefined)))
        return { id, proposed, sessions, seen }
      }),
    ),
  )
  expect(result.proposed).toEqual({ sessionId: result.id })
  expect(result.sessions.map((session) => session.id)).toEqual([result.id])
  expect(result.seen).toEqual([
    { _tag: "notify", appName: "Demo", message: "Build done" },
    { _tag: "propose", appName: "Demo", sessionId: result.id, text: "Look at these logs" },
  ])
})

test("a declared command is listed while the mini-app is connected and ivin run reaches its handler", async () => {
  const world = newWorld({ commands: [{ id: "greet", title: "Greet" }] })
  const result = await withChannel(world, (client, env) =>
    Effect.scoped(
      Effect.gen(function* () {
        const lists: string[][] = []
        yield* client["miniApp.commands"]().pipe(
          Stream.runForEach((list) => Effect.sync(() => void lists.push(list.map(({ id }) => id)))),
          Effect.forkScoped,
        )
        yield* connected(env, async (app) => {
          app.onCommand("greet", (args) => ({ hello: (args as { name: string }).name }))
        })
        yield* promise(() => until(() => (lists.at(-1)?.length === 1 ? true : undefined)))
        const answer = yield* client["plugin.run"]({
          method: "app.demo.greet",
          args: { name: "Ada" },
        })
        return { lists, answer }
      }),
    ),
  )
  expect(result.lists.at(-1)).toEqual(["app.demo.greet"])
  expect(result.answer).toEqual({ hello: "Ada" })
})

test("a command the mini-app does not answer fails after the timeout", async () => {
  const world = newWorld({ commands: [{ id: "hang", title: "Hang" }] })
  const failure = await withChannel(world, (client, env) =>
    Effect.scoped(
      Effect.gen(function* () {
        yield* connected(env, async (app) => {
          app.onCommand("hang", () => new Promise(() => {}))
        })
        const run = client["miniApp.runCommand"]({ command: "app.demo.hang", args: null })
        // The command appears once the connection is accepted.
        for (;;) {
          const outcome = yield* Effect.flip(run)
          if (outcome.code !== "not_found") return outcome
          yield* Effect.sleep("20 millis")
        }
      }),
    ),
  )
  expect(failure).toMatchObject({
    _tag: "CallFailed",
    code: "timed_out",
    reason: "The mini-app did not answer in 0.3 s.",
  })
})

test("the theme goes to a channel when it connects and again when the window changes it", async () => {
  const world = newWorld({})
  const light: IvinTheme = { tokens: { "--iv-bg": "#fff" }, surface: "flat", colorScheme: "light" }
  const dark: IvinTheme = { tokens: { "--iv-bg": "#000" }, surface: "relief", colorScheme: "dark" }
  const themes = await withChannel(world, (client, env) =>
    Effect.scoped(
      Effect.gen(function* () {
        yield* client["miniApp.setTheme"]({ theme: light })
        const seen: IvinTheme[] = []
        yield* connected(env, async (app) => {
          app.onThemeChanged((theme) => void seen.push(theme))
        })
        yield* promise(() => until(() => (seen.length === 1 ? true : undefined)))
        yield* client["miniApp.setTheme"]({ theme: dark })
        yield* promise(() => until(() => (seen.length === 2 ? true : undefined)))
        return seen
      }),
    ),
  )
  expect(themes).toEqual([light, dark])
})

test("a mini-app's accent replaces the window's and tints its neutrals in the theme it gets, and a new accent in app.json is sent again", async () => {
  const world = newWorld({ accent: "hue-1" })
  const theme: IvinTheme = {
    tokens: {
      "--iv-accent": "#a9d9a0",
      "--iv-accent-hover": "#bde5b5",
      "--iv-accent-contrast": "#0b2318",
      "--iv-bubble": "color-mix(in srgb, #a9d9a0 9%, #1e2823)",
      "--iv-project-hue-1": "#8fadd6",
      "--iv-project-hue-1-hover": "#abc2e0",
      "--iv-project-hue-1-contrast": "#151a20",
      "--iv-project-hue-2": "#d2b273",
      "--iv-project-hue-2-hover": "#ddc596",
      "--iv-project-hue-2-contrast": "#201b11",
    },
    surface: "flat",
    colorScheme: "dark",
  }
  const accents = await withChannel(world, (client, env) =>
    Effect.scoped(
      Effect.gen(function* () {
        yield* client["miniApp.setTheme"]({ theme })
        const seen: IvinTheme[] = []
        yield* connected(env, async (app) => {
          app.onThemeChanged((next) => void seen.push(next))
        })
        yield* promise(() => until(() => (seen.length === 1 ? true : undefined)))
        writeFileSync(
          join(world.appId, "app.json"),
          JSON.stringify({ name: "Demo", start: "x", accent: "hue-2" }),
        )
        yield* promise(() => until(() => (seen.length === 2 ? true : undefined)))
        return seen.map(({ tokens }) => [
          tokens["--iv-accent"],
          tokens["--iv-accent-hover"],
          tokens["--iv-accent-contrast"],
          tokens["--iv-bubble"],
        ])
      }),
    ),
  )
  expect(accents).toEqual([
    ["#8fadd6", "#abc2e0", "#151a20", "color-mix(in srgb, #8fadd6 9%, #20262e)"],
    ["#d2b273", "#ddc596", "#201b11", "color-mix(in srgb, #d2b273 9%, #29251c)"],
  ])
})

test("a command two mini-apps declare under one id runs in the mini-app of the project it is run for", async () => {
  const world = newWorld({ commands: [{ id: "which", title: "Which" }] })
  const project = realFolder("ivin-ch-project-")
  mkdirSync(join(project, ".git"))
  const projectApp = join(project, ".ivin", "apps", "demo")
  mkdirSync(projectApp, { recursive: true })
  writeFileSync(
    join(projectApp, "app.json"),
    JSON.stringify({ name: "Demo", start: "x", commands: [{ id: "which", title: "Which" }] }),
  )
  const answers = await withChannel(world, (client, userEnv) =>
    Effect.scoped(
      Effect.gen(function* () {
        yield* client["project.open"]({ path: project })
        const listed = yield* client["miniApp.list"]({ folder: project })
        const hash = listed.apps.find((app) => app.id === projectApp)!.hash
        yield* client["miniApp.trust"]({ appId: projectApp, hash })
        yield* client["miniApp.start"]({ appId: projectApp })
        const projectEnv = yield* promise(() => until(() => world.launcher.envs[1]))
        yield* connected(userEnv, async (app) => void app.onCommand("which", () => "user"))
        yield* connected(projectEnv, async (app) => void app.onCommand("which", () => "project"))
        const run = (projectPath: string) =>
          client["miniApp.runCommand"]({ command: "app.demo.which", args: null, projectPath })
        // The project's copy answers once its connection is accepted.
        let inProject: unknown = null
        for (let attempt = 0; attempt < 250 && inProject !== "project"; attempt++) {
          inProject = yield* run(project).pipe(Effect.orElseSucceed(() => null))
          if (inProject !== "project") yield* Effect.sleep("20 millis")
        }
        return { inProject, elsewhere: yield* run("/somewhere/else") }
      }),
    ),
  )
  expect(answers).toEqual({ inProject: "project", elsewhere: "user" })
})

test("a restart ends the earlier process's connection before the new manifest applies", async () => {
  const world = newWorld({ permissions: { notify: ["show"] } })
  const error = await withChannel(world, (client, env) =>
    Effect.scoped(
      Effect.gen(function* () {
        const app = yield* connected(env)
        yield* promise(() => app.sessions.list().catch(() => undefined))
        yield* client["miniApp.restart"]({ appId: world.appId })
        return yield* refusal(() => app.notify("still here?"))
      }),
    ),
  )
  expect(error?.message).toBe("The channel to ivin is closed.")
})

test("a mini-app lists its project's sessions with their last activity and open tab, and hears of a tab and a session opening", async () => {
  const world = newWorld({ permissions: { sessions: ["read"], tabs: ["read"] } })
  const project = realFolder("ivin-ch-project-")
  const result = await withChannel(world, (client, env) =>
    Effect.scoped(
      Effect.gen(function* () {
        yield* client["project.open"]({ path: project })
        const first = yield* client["session.create"]({ projectPath: project })
        yield* client["tab.open"]({ sessionId: first.id })
        const created: string[] = []
        const opened: unknown[] = []
        const app = yield* connected(env, async (connecting) => {
          connecting.events.on("session.created", ({ session }) => void created.push(session.id))
          connecting.events.on("tab.opened", ({ tab }) => void opened.push(tab))
        })
        const listed = yield* promise(() => app.sessions.list())
        const second = yield* client["session.create"]({ projectPath: project })
        yield* client["tab.open"]({ sessionId: second.id })
        yield* promise(() => until(() => (opened.length === 1 ? true : undefined)))
        const got = yield* promise(() => app.sessions.get(second.id))
        return { first, second, listed, created, opened, got }
      }),
    ),
  )
  expect(result.listed).toEqual([
    expect.objectContaining({
      id: result.first.id,
      tabOpen: true,
      started: false,
      lastActivityAt: { epochMilliseconds: result.first.lastActivityAt.epochMilliseconds },
    }),
  ])
  expect(result.created).toEqual([result.second.id])
  expect(result.opened).toEqual([
    { projectPath: result.second.projectPath, sessionId: result.second.id },
  ])
  expect(result.got).toMatchObject({ id: result.second.id, tabOpen: true })
})

test("a message a mini-app sends starts the agent's turn, and the mini-app hears of its transcript", async () => {
  const world = newWorld({ permissions: { sessions: ["send"], transcript: ["read"] } })
  const project = realFolder("ivin-ch-project-")
  const result = await withChannel(
    world,
    (client, env) =>
      Effect.scoped(
        Effect.gen(function* () {
          yield* client["project.open"]({ path: project })
          const { id } = yield* client["session.create"]({ projectPath: project })
          const events: string[] = []
          const app = yield* connected(env, async (connecting) => {
            connecting.events.on("transcript.event", ({ event }) => void events.push(event.type))
          })
          yield* promise(() => app.sessions.send(id, "Look at the failing pod"))
          yield* waitUntil(sessionOf(client, id, project), (s) => s.started && s.status === "idle")
          const messages = yield* client["transcript.listUserMessages"]({ sessionId: id })
          const event = yield* promise(() => app.transcript.getEvent("no-such-event"))
          return { messages: messages.map(({ text }) => text), events, event }
        }),
      ),
    { turns: [[running, idle]] },
  )
  expect(result.messages).toEqual(["Look at the failing pod"])
  expect(result.events.length).toBeGreaterThan(0)
  expect(result.event).toBeUndefined()
})

type ListedEvents = Awaited<ReturnType<IvinApp["transcript"]["listEvents"]>>

test("a mini-app lists the past tool calls of its project's sessions then hears the new ones, and is refused another project's", async () => {
  const world = newWorld({ permissions: { transcript: ["read"] } })
  const project = realFolder("ivin-ch-project-")
  const other = realFolder("ivin-ch-other-")
  const called = (toolCallId: string): ScriptedElement => ({
    type: "tool_call",
    toolCallId,
    name: "Bash",
    input: {},
    raw: null,
  })
  const result = await withChannel(
    world,
    (client, env) =>
      Effect.scoped(
        Effect.gen(function* () {
          yield* client["project.open"]({ path: project })
          const { id } = yield* client["session.create"]({ projectPath: project })
          const turn = (messageId: string) =>
            client["session.sendMessage"]({ sessionId: id, messageId, text: "go" })
          yield* turn("m1")
          yield* waitUntil(sessionOf(client, id, project), (s) => s.started && s.status === "idle")
          const seen: unknown[] = []
          const app = yield* connected(env, async ({ events }) => {
            events.on("transcript.event", { type: "tool_call" }, ({ event }) =>
              seen.push(event["toolCallId"]),
            )
          })
          let after: number | null = null
          do {
            const from: number | null = after
            const page: ListedEvents = yield* promise(() =>
              app.transcript.listEvents(id, { type: "tool_call", after: from, limit: 1 }),
            )
            seen.push(...page.events.map((event) => event["toolCallId"]))
            after = page.next
          } while (after !== null)
          yield* turn("m2")
          yield* promise(() => until(() => (seen.includes("t3") ? true : undefined)))
          const elsewhere = yield* client["session.create"]({ projectPath: other })
          const refused = yield* refusal(() => app.transcript.listEvents(elsewhere.id))
          return { seen, refused: refused?.message, elsewhere: elsewhere.id }
        }),
      ),
    {
      turns: [
        [running, called("t1"), called("t2"), idle],
        [running, called("t3"), idle],
      ],
    },
  )
  expect(result.seen).toEqual(["t1", "t2", "t3"])
  expect(result.refused).toBe(`No session "${result.elsewhere}" in the mini-app's project.`)
})

test("a mini-app hears of a session's whole life and its tab's closing, a stopped handler apart", async () => {
  const world = newWorld({ permissions: { sessions: ["read"], tabs: ["read"] } })
  const project = realFolder("ivin-ch-project-")
  const result = await withChannel(world, (client, env) =>
    Effect.scoped(
      Effect.gen(function* () {
        yield* client["project.open"]({ path: project })
        const log: string[] = []
        const stopped: string[] = []
        let stop = () => {}
        const app = yield* connected(env, async ({ events }) => {
          events.on("session.created", () => log.push("created"))
          stop = events.on("session.changed", ({ session }) => stopped.push(session.title))
          events.on("session.changed", ({ session, previous }) => {
            if (session.title !== previous.title) log.push(`renamed ${session.title}`)
          })
          events.on("session.archived", ({ session }) => log.push(`archived ${session.id}`))
          events.on("session.restored", ({ session }) => log.push(`restored ${session.id}`))
          events.on("session.deleted", (event) => log.push(`deleted ${JSON.stringify(event)}`))
          events.on("tab.closed", ({ tab }) => log.push(`closed ${JSON.stringify(tab)}`))
        })
        yield* promise(() => app.sessions.list())
        const { id, projectPath } = yield* client["session.create"]({ projectPath: project })
        const heard = (line: string) =>
          promise(() => until(() => (log.some((l) => l.startsWith(line)) ? true : undefined)))
        yield* client["session.rename"]({ sessionId: id, title: "One", by: "user" })
        yield* heard("renamed One")
        stop()
        yield* client["session.rename"]({ sessionId: id, title: "Two", by: "user" })
        yield* heard("renamed Two")
        yield* client["tab.open"]({ sessionId: id })
        yield* client["tab.close"]({ sessionId: id })
        yield* heard("closed")
        yield* client["session.archive"]({ sessionId: id })
        yield* heard("archived")
        yield* client["session.restore"]({ sessionId: id })
        yield* heard("restored")
        yield* client["session.delete"]({ sessionId: id })
        yield* heard("deleted")
        return { id, projectPath, log, stopped }
      }),
    ),
  )
  const { id, projectPath } = result
  expect(result.log).toEqual([
    "created",
    "renamed One",
    "renamed Two",
    `closed ${JSON.stringify({ projectPath, sessionId: id })}`,
    `archived ${id}`,
    `restored ${id}`,
    `deleted ${JSON.stringify({ sessionId: id })}`,
  ])
  expect(result.stopped).toContain("One")
  expect(result.stopped).not.toContain("Two")
})

test("a connection with a type filter is sent no transcript event of another type, and none once it unsubscribed", async () => {
  const world = newWorld({ permissions: { transcript: ["read"] } })
  const project = realFolder("ivin-ch-project-")
  const lines = await withChannel(
    world,
    (client, env) =>
      Effect.gen(function* () {
        yield* client["project.open"]({ path: project })
        const { id } = yield* client["session.create"]({ projectPath: project })
        const received: Array<{ id?: number; params?: { event: { type: string } } }> = []
        // The SDK drops what its handlers did not ask for, so only the raw lines show what ivin sends.
        const socket = connect(env["IVIN_APP_SOCKET"]!)
        createInterface({ input: socket }).on("line", (line) => received.push(JSON.parse(line)))
        const request = (requestId: number, method: string, params: object) =>
          promise(async () => {
            socket.write(`${JSON.stringify({ jsonrpc: "2.0", id: requestId, method, params })}\n`)
            await until(() => received.find((message) => message.id === requestId))
          })
        const filter = { event: "transcript.event", type: "tool_call" }
        const turn = (messageId: string) =>
          client["session.sendMessage"]({ sessionId: id, messageId, text: messageId }).pipe(
            Effect.andThen(
              waitUntil(sessionOf(client, id, project), (s) => s.turn > 0 && s.status === "idle"),
            ),
          )
        yield* request(1, "hello", { token: env["IVIN_APP_TOKEN"] })
        yield* request(2, "events.subscribe", filter)
        const sent = () =>
          received.flatMap(({ params }) => (params?.event ? [params.event.type] : []))
        yield* turn("m1")
        yield* promise(() => until(() => (sent().length > 0 ? true : undefined)))
        yield* request(3, "events.unsubscribe", filter)
        yield* turn("m2")
        yield* waitUntil(itemsOf(client, id), (items) =>
          items.some((item) => item.type === "tool_call" && item.toolCallId === "t2"),
        )
        yield* request(4, "events.unsubscribe", filter)
        socket.destroy()
        return sent()
      }),
    {
      turns: ["t1", "t2"].map((toolCallId) => [
        running,
        { type: "tool_call" as const, toolCallId, name: "Bash", input: {}, raw: null },
        { type: "tool_result" as const, toolCallId, output: "", isError: false, raw: null },
        idle,
      ]),
    },
  )
  expect(lines).toEqual(["tool_call"])
})

test("a mini-app hears of its project's annotations of the kind it asked for, those of a deleted session included, and of no other project's", async () => {
  const world = newWorld({ permissions: { annotations: ["read"] } })
  const project = realFolder("ivin-ch-project-")
  const elsewhere = realFolder("ivin-ch-elsewhere-")
  const log = await withChannel(world, (client, env) =>
    Effect.scoped(
      Effect.gen(function* () {
        yield* client["project.open"]({ path: project })
        const log: string[] = []
        const app = yield* connected(env, async ({ events }) => {
          events.on("annotation.changed", { kind: "pr" }, ({ annotation, previous }) =>
            log.push(`${annotation.data.checks} after ${previous?.data.checks}`),
          )
          events.on("annotation.removed", ({ annotation }) =>
            log.push(
              `removed ${annotation.ns} ${annotation.kind} ${JSON.stringify(annotation.data)}`,
            ),
          )
        })
        const inside = yield* client["session.create"]({ projectPath: project })
        const outside = yield* client["session.create"]({ projectPath: elsewhere })
        yield* promise(() => app.annotations.list({ _tag: "session", sessionId: inside.id }))
        const annotate = (sessionId: string, kind: string, data: Json) =>
          client["annotation.add"]({
            target: { _tag: "session", sessionId },
            ns: "github",
            kind,
            data,
          })
        const pr = (checks: string) => ({
          url: "https://github.com/acme/shop/pull/1",
          relation: "created",
          checks,
        })
        yield* annotate(outside.id, "pr", pr("failing"))
        yield* client["session.delete"]({ sessionId: outside.id })
        yield* annotate(inside.id, "pr", pr("pending"))
        yield* annotate(inside.id, "pr", pr("passing"))
        yield* annotate(inside.id, "note", 1)
        yield* promise(() => until(() => (log.length === 2 ? true : undefined)))
        yield* client["session.delete"]({ sessionId: inside.id })
        yield* promise(() => until(() => (log.length === 4 ? true : undefined)))
        return log
      }),
    ),
  )
  expect(log).toEqual([
    "pending after undefined",
    "passing after pending",
    `removed github pr ${JSON.stringify({ url: "https://github.com/acme/shop/pull/1", relation: "created", checks: "passing" })}`,
    "removed github note 1",
  ])
})

test("a session a mini-app creates with a first message shows in its project's tab bar and sends it", async () => {
  const world = newWorld({ permissions: { sessions: ["create"] } })
  const project = realFolder("ivin-ch-project-")
  const result = await withChannel(
    world,
    (client, env) =>
      Effect.scoped(
        Effect.gen(function* () {
          yield* client["project.open"]({ path: project })
          const open = yield* client["session.create"]({ projectPath: project })
          yield* client["tab.open"]({ sessionId: open.id })
          const pushed: string[][] = []
          yield* client["tab.watchPushed"]().pipe(
            Stream.runForEach((tabs) =>
              Effect.sync(
                () =>
                  void pushed.push(
                    tabs.tabs.flatMap((tab) => (tab.kind === "session" ? [tab.sessionId] : [])),
                  ),
              ),
            ),
            Effect.forkScoped,
          )
          const watched = new Set<string>()
          yield* client["session.watch"]({ projectPath: project }).pipe(
            Stream.runForEach((change) =>
              Effect.sync(() => {
                if (change._tag === "changed") watched.add(change.session.id)
              }),
            ),
            Effect.forkScoped,
          )
          yield* Effect.sleep("50 millis")
          const app = yield* connected(env)
          const session = yield* promise(() =>
            app.sessions.create({ projectPath: project, text: "Summarise the logs" }),
          )
          const silent = yield* promise(() => app.sessions.create({ projectPath: project }))
          yield* promise(() => until(() => (watched.has(silent.id) ? true : undefined)))
          const tabs = yield* client["tab.list"]({ projectPath: project })
          yield* waitUntil(
            sessionOf(client, session.id, project),
            (s) => s.started && s.status === "idle",
          )
          const messages = yield* client["transcript.listUserMessages"]({ sessionId: session.id })
          return { open, session, tabs, pushed, messages: messages.map(({ text }) => text) }
        }),
      ),
    { turns: [[running, idle]] },
  )
  expect(result.tabs.tabs.slice(0, 2)).toEqual([
    { kind: "session", sessionId: result.open.id, projectPath: result.session.projectPath },
    { kind: "session", sessionId: result.session.id, projectPath: result.session.projectPath },
  ])
  expect(result.tabs.selectedSessionId).toBe(result.open.id)
  expect(result.pushed).toContainEqual([result.open.id, result.session.id])
  expect(result.messages).toEqual(["Summarise the logs"])
})

test("a mini-app calls a plugin's method, which can fail with a code and details, annotates its project and asks for an approval", async () => {
  const world = newWorld({
    permissions: {
      methods: ["call", "k8s.pods"],
      annotations: ["read", "write"],
      approvals: ["request"],
    },
  })
  const project = realFolder("ivin-ch-project-")
  const result = await withChannel(world, (client, env) =>
    Effect.scoped(
      Effect.gen(function* () {
        yield* client["project.open"]({ path: project })
        const { id } = yield* client["session.create"]({ projectPath: project })
        const bridge = yield* PluginBridge
        bridge.connect({
          beforeSpawn: () => Effect.succeed({ env: {}, warnings: [] }),
          callMethod: (id, args, caller, listed) =>
            id === "k8s.pods"
              ? Effect.succeed({ ran: id, args, caller, listed: [...(listed ?? [])] })
              : Effect.fail(
                  new CallFailed({
                    id,
                    code: "no_cluster",
                    reason: "No cluster.",
                    details: { tried: 2 },
                  }),
                ),
          callTool: (id) => Effect.fail(callNotFound(id)),
          listMethods: Effect.succeed([]),
        })
        const app = yield* connected(env)
        const ran = yield* promise(() => app.methods.call("k8s.pods", { ns: "default" }))
        const elsewhere = yield* refusal(() =>
          app.methods.call("k8s.pods", { projectPath: "/elsewhere" }),
        )
        const failed = yield* refusal(() => app.methods.call("k8s.nodes"))
        const nameless = yield* refusal(() => app.methods.call(""))
        const target = { _tag: "project", projectPath: project } as const
        yield* promise(() => app.annotations.add(target, { kind: "note", data: { n: 1 } }))
        const mine = yield* promise(() => app.annotations.list(target))
        const choice = yield* promise(() =>
          app.approvals.request(id, {
            title: "Delete the pod?",
            choices: [{ id: "yes", label: "Yes" }],
          }),
        )
        const outside = yield* refusal(() =>
          app.annotations.list({ _tag: "project", projectPath: "/elsewhere" }),
        )
        return { ran, elsewhere, failed, nameless, mine, choice, outside }
      }),
    ),
  )
  expect(result.ran).toEqual({
    ran: "k8s.pods",
    args: { ns: "default" },
    caller: { kind: "miniApp", id: expect.stringMatching(/\/apps\/demo$/) },
    listed: ["k8s.pods"],
  })
  expect(result.elsewhere).toMatchObject({ methodCode: "not_permitted" })
  expect(result.failed).toMatchObject({
    message: "No cluster.",
    methodCode: "no_cluster",
    details: { tried: 2 },
  })
  expect(result.nameless).toMatchObject({ methodCode: "failed" })
  expect(result.mine.map(({ ns, kind, data }) => ({ ns, kind, data }))).toEqual([
    { ns: "app.demo", kind: "note", data: { n: 1 } },
  ])
  // No turn runs in the session, so no one could answer.
  expect(result.choice).toBeNull()
  expect(result.outside?.message).toBe("The project /elsewhere is not the mini-app's.")
})

test("a declared command with an input schema is an agent tool", async () => {
  const world = newWorld({
    commands: [
      { id: "pods", title: "List pods", description: "{ ns }", input: { type: "object" } },
      { id: "greet", title: "Greet" },
    ],
  })
  const project = realFolder("ivin-ch-project-")
  const result = await withChannel(world, (client, env) =>
    Effect.scoped(
      Effect.gen(function* () {
        yield* connected(env, async (app) => {
          app.onCommand("pods", (args) => ({ pods: [(args as { ns: string }).ns] }))
        })
        const tools = yield* waitUntil(client["plugin.methods"]({}), (list) => list.length > 0)
        yield* client["project.open"]({ path: project })
        const { id } = yield* client["session.create"]({ projectPath: project })
        const answer = yield* client["plugin.callTool"]({
          method: "app.demo.pods",
          args: { ns: "kube-system" },
          sessionId: id,
        })
        const forGone = yield* client["plugin.methods"]({ sessionId: "gone" })
        const fromGone = yield* client["plugin.callTool"]({
          method: "app.demo.pods",
          args: { ns: "kube-system" },
          sessionId: "gone",
        }).pipe(Effect.flip)
        yield* client["project.close"]({ path: project })
        const forClosed = yield* client["plugin.methods"]({ sessionId: id })
        return { tools, answer, forGone, fromGone, forClosed }
      }),
    ),
  )
  expect(result.tools).toEqual([
    {
      method: "app.demo.pods",
      plugin: "app.demo",
      description: "{ ns }",
      args: { type: "object" },
      agentTool: true,
    },
  ])
  expect(result.answer).toEqual({ pods: ["kube-system"] })
  expect(result.forGone).toEqual([])
  expect(result.forClosed).toEqual([])
  expect(result.fromGone).toMatchObject({
    _tag: "CallFailed",
    reason: "No session gone in an open project.",
  })
})

test("a user mini-app opened from two projects runs once in each, and each run acts in its own project", async () => {
  const world = newWorld({
    permissions: { sessions: ["read"], composer: ["propose"], annotations: ["write"] },
  })
  const projects = [realFolder("ivin-ch-a-"), realFolder("ivin-ch-b-")]
  const result = await withChannel(
    world,
    (client) =>
      Effect.scoped(
        Effect.gen(function* () {
          yield* followWindow(client)
          const ids: string[] = []
          for (const project of projects) {
            yield* client["project.open"]({ path: project })
            ids.push((yield* client["session.create"]({ projectPath: project })).id)
            yield* client["miniApp.attach"]({ appId: world.appId, projectPath: project }).pipe(
              Stream.runDrain,
              Effect.forkScoped,
            )
          }
          yield* promise(() => until(() => world.launcher.envs[1]))
          const runs = []
          for (const env of world.launcher.envs) {
            const app = yield* connected(env)
            const listed = yield* promise(() => app.sessions.list())
            const proposed = yield* promise(() =>
              until(() => app.proposeToComposer("hello").catch(() => undefined)),
            )
            runs.push({
              app,
              project: app.projectPath,
              sessions: listed.map((session) => session.id),
              proposed: proposed.sessionId,
            })
          }
          const [first, second] = runs
          const note = yield* promise(() =>
            first!.app.annotations.add(
              { _tag: "project", projectPath: first!.project! },
              { kind: "note", data: null },
            ),
          )
          const removal = yield* refusal(() => second!.app.annotations.remove(note.id))
          return {
            ids,
            runs: runs.map(({ project, sessions, proposed }) => ({ project, sessions, proposed })),
            removal,
          }
        }),
      ),
    { start: false },
  )
  const byProject = (a: { project: string | null }, b: { project: string | null }) =>
    (a.project ?? "").localeCompare(b.project ?? "")
  expect(result.runs.toSorted(byProject)).toEqual(
    projects
      .map((project, index) => ({
        project,
        sessions: [result.ids[index]],
        proposed: result.ids[index],
      }))
      .toSorted(byProject),
  )
  expect(result.removal?.message).toBe("The annotation is on another project.")
})

test("cancelling a mini-app's tool call leaves the approval its handler asked for unanswered and aborts the handler's signal", async () => {
  const world = newWorld({
    permissions: { approvals: ["request"] },
    commands: [{ id: "drop", title: "Drop the pod", input: { type: "object" } }],
  })
  const project = realFolder("ivin-ch-project-")
  const settled: Array<{ readonly choice: string | null; readonly aborted: boolean }> = []
  const result = await withChannel(
    world,
    (client, env) =>
      Effect.scoped(
        Effect.gen(function* () {
          yield* client["project.open"]({ path: project })
          const { id } = yield* client["session.create"]({ projectPath: project })
          yield* client["session.sendMessage"]({ sessionId: id, messageId: "m1", text: "go" })
          yield* waitUntil(sessionOf(client, id, project), (s) => s.status === "working")
          yield* connected(env, async (app) => {
            app.onCommand("drop", async (_args, { signal }) => {
              const choice = await app.approvals.request(id, {
                title: "Drop the pod?",
                choices: [{ id: "yes", label: "Yes" }],
              })
              settled.push({ choice, aborted: signal.aborted })
            })
          })
          yield* waitUntil(client["plugin.methods"]({}), (list) => list.length > 0)
          const call = yield* client["plugin.callTool"]({
            method: "app.demo.drop",
            args: {},
            sessionId: id,
          }).pipe(Effect.forkChild)
          yield* waitUntil(itemsOf(client, id), (items) =>
            items.some((item) => item.type === "approval"),
          )
          yield* Fiber.interrupt(call)
          const items = yield* waitUntil(itemsOf(client, id), (items) =>
            items.some((item) => item.type === "approval" && item.decision === "unanswered"),
          )
          yield* promise(() => until(() => settled[0]))
          return { approval: items.find((item) => item.type === "approval") }
        }),
      ),
    { turns: [[running]] },
  )
  expect(result.approval).toMatchObject({ decision: "unanswered" })
  expect(settled).toEqual([{ choice: null, aborted: true }])
})
