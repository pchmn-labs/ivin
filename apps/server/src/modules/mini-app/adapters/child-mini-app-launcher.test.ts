import { Effect } from "effect"
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs"
import { createServer } from "node:net"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterAll, expect, test, vi } from "vitest"
import { installedPnpmFolder } from "../../plugin/adapters/pnpm.ts"
import { MiniAppLauncher } from "../usecases/mini-app-launcher.ts"
import { layerChildMiniAppLauncher } from "./child-mini-app-launcher.ts"

// Real processes: about a second alone, more when the suite runs beside it.
vi.setConfig({ testTimeout: 30_000 })

const madeFolders: string[] = []
afterAll(() => {
  for (const made of madeFolders) rmSync(made, { recursive: true, force: true })
})
const folder = () => {
  const made = realpathSync(mkdtempSync(join(tmpdir(), "ivin-launcher-")))
  madeFolders.push(made)
  return made
}

const until = async (check: () => Promise<boolean>) => {
  for (let attempt = 0; attempt < 600; attempt++) {
    if (await check()) return true
    await new Promise((resolve) => setTimeout(resolve, 25))
  }
  return false
}

test("the launcher runs a command from a folder with PORT set, through ivin's node, and a kill takes it away", async () => {
  const home = folder()
  const cwd = folder()
  const output: string[] = []
  const exits: (number | null)[] = []
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      const launcher = yield* MiniAppLauncher
      const port = yield* launcher!.freePort(null)
      const process = yield* launcher!.spawn(
        `node -e "require('node:net').createServer().listen(process.env.PORT, '127.0.0.1', () => console.log('listening in ' + process.cwd()))"`,
        cwd,
        port,
        { onData: (text) => void output.push(text), onExit: (code) => void exits.push(code) },
        {},
      )
      const opened = yield* Effect.promise(() =>
        until(() => Effect.runPromise(launcher!.portAccepts(port))),
      )
      // The port can accept before the line printed on listening has crossed the pipe.
      yield* Effect.promise(() => until(async () => output.join("").includes("listening in")))
      yield* process.kill
      const closed = yield* Effect.promise(() =>
        until(async () => !(await Effect.runPromise(launcher!.portAccepts(port)))),
      )
      const exited = yield* Effect.promise(() => until(async () => exits.length > 0))
      return { opened, closed, exited }
    }).pipe(Effect.provide(layerChildMiniAppLauncher(home, "/unused-pnpm-folder"))),
  )

  expect(result).toEqual({ opened: true, closed: true, exited: true })
  expect(output.join("")).toContain(`listening in ${cwd}`)
  expect(exits).toHaveLength(1)
})

// Written by pnpm's defaults, as an author's own `pnpm install` writes it.
const LOCKFILE = `lockfileVersion: '9.0'

settings:
  autoInstallPeers: true
  excludeLinksFromLockfile: false

importers:

  .:
    dependencies:
      dep:
        specifier: link:./dep
        version: link:dep
`

const miniAppWithLockfile = (dependencies: Record<string, string>) => {
  const made = folder()
  mkdirSync(join(made, "dep"))
  writeFileSync(
    join(made, "dep", "package.json"),
    JSON.stringify({ name: "dep", version: "1.0.0" }),
  )
  writeFileSync(
    join(made, "package.json"),
    JSON.stringify({ name: "demo", private: true, dependencies }),
  )
  writeFileSync(join(made, "pnpm-lock.yaml"), LOCKFILE)
  return made
}

const install = (cwd: string) =>
  Effect.runPromise(
    Effect.gen(function* () {
      const launcher = yield* MiniAppLauncher
      const started = yield* launcher!.install(cwd, () => {})
      return yield* started.done
    }).pipe(Effect.provide(layerChildMiniAppLauncher(folder(), installedPnpmFolder()))),
  )

test("an install leaves the mini-app's lockfile as it is, so its hash does not change", async () => {
  const cwd = miniAppWithLockfile({ dep: "link:./dep" })

  expect(await install(cwd)).toBe(true)
  expect(readFileSync(join(cwd, "pnpm-lock.yaml"), "utf8")).toBe(LOCKFILE)
})

test("an install fails on a lockfile that package.json outgrew, and does not rewrite it", async () => {
  const cwd = miniAppWithLockfile({ dep: "link:./dep", other: "link:./dep" })

  expect(await install(cwd)).toBe(false)
  expect(readFileSync(join(cwd, "pnpm-lock.yaml"), "utf8")).toBe(LOCKFILE)
})

test("freePort gives the preferred port while it is free, and another one once it is taken", async () => {
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      const launcher = yield* MiniAppLauncher
      const first = yield* launcher!.freePort(null)
      const again = yield* launcher!.freePort(first)
      const holder = createServer()
      yield* Effect.promise(
        () => new Promise<void>((resolve) => holder.listen(first, "127.0.0.1", resolve)),
      )
      const taken = yield* launcher!.freePort(first)
      holder.close()
      return { first, again, taken }
    }).pipe(Effect.provide(layerChildMiniAppLauncher(folder(), "/unused-pnpm-folder"))),
  )

  expect(result.again).toBe(result.first)
  expect(result.taken).not.toBe(result.first)
})
