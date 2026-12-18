import { Effect } from "effect"
import { mkdtempSync, realpathSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterAll, expect, test, vi } from "vitest"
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
      const port = yield* launcher!.freePort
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
