import { type IvinApp, type IvinTheme, IvinError, NOT_IN_IVIN, connectToIvin } from "@ivin/app"
import type { MiniAppWindowRequest } from "@ivin/contracts/mini-app"
import { Effect, Layer, Stream } from "effect"
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterAll, expect, test, vi } from "vitest"
import { layerFsMiniAppFiles } from "../modules/mini-app/adapters/fs-mini-app-files.ts"
import { layerUnixMiniAppSockets } from "../modules/mini-app/adapters/unix-mini-app-sockets.ts"
import { MiniAppCallTimeout } from "../modules/mini-app/usecases/mini-app-channels.ts"
import {
  MiniAppLauncher,
  type MiniAppLauncherService,
} from "../modules/mini-app/usecases/mini-app-launcher.ts"
import { layerServices } from "./handlers.ts"
import { type Client, makeClient, serverLayer } from "./test-server.ts"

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
  use: (client: Client, env: Record<string, string>) => Effect.Effect<A, E, never>,
) =>
  Effect.runPromise(
    Effect.gen(function* () {
      const client = yield* makeClient()
      yield* client["miniApp.start"]({ appId: world.appId })
      const env = yield* Effect.promise(() => until(() => world.launcher.envs[0]))
      return yield* use(client, env)
    }).pipe(
      Effect.provide(
        serverLayer({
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
  const world = newWorld({ permissions: ["notify"] })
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

test("a call whose permission app.json does not declare is refused with a clear error", async () => {
  const world = newWorld({ permissions: ["notify"] })
  const error = await withChannel(world, (_client, env) =>
    Effect.scoped(
      Effect.gen(function* () {
        const app = yield* connected(env)
        return yield* refusal(() => app.listSessions())
      }),
    ),
  )
  expect(error?.code).toBe(-32003)
  expect(error?.message).toBe('sessions.list needs "sessions.list" in the permissions of app.json.')
})

test("notify and composer.propose reach the window, the proposal in a session of the project", async () => {
  const world = newWorld({ permissions: ["notify", "composer.propose", "sessions.list"] })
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
        const sessions = yield* promise(() => app.listSessions())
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
          command: "app.demo.greet",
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
          if (outcome._tag !== "CommandNotFound") return outcome
          yield* Effect.sleep("20 millis")
        }
      }),
    ),
  )
  expect(failure).toMatchObject({
    _tag: "CommandFailed",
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

test("a mini-app's accent replaces the window's in the theme it gets, and a new accent in app.json is sent again", async () => {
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
    ["#8fadd6", "#abc2e0", "#151a20", "color-mix(in srgb, #8fadd6 9%, #1e2823)"],
    ["#d2b273", "#ddc596", "#201b11", "color-mix(in srgb, #d2b273 9%, #1e2823)"],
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
  const world = newWorld({ permissions: ["notify"] })
  const error = await withChannel(world, (client, env) =>
    Effect.scoped(
      Effect.gen(function* () {
        const app = yield* connected(env)
        yield* promise(() => app.listSessions().catch(() => undefined))
        yield* client["miniApp.restart"]({ appId: world.appId })
        return yield* refusal(() => app.notify("still here?"))
      }),
    ),
  )
  expect(error?.message).toBe("The channel to ivin is closed.")
})
