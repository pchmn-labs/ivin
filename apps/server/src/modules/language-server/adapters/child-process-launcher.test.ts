import { Effect, Exit, Fiber } from "effect"
import { chmodSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { expect, test, vi } from "vitest"
import { LanguageServerLauncher } from "../usecases/language-server-process.ts"
import { layerChildProcessLauncher } from "./child-process-launcher.ts"

vi.setConfig({ testTimeout: 10_000 })

const script = (body: string) => {
  const folder = realpathSync(mkdtempSync(join(tmpdir(), "ivin-launcher-")))
  const file = join(folder, "fake")
  writeFileSync(file, `#!/usr/bin/env node\n${body}\n`)
  chmodSync(file, 0o755)
  return { folder, file }
}

const run = <A, E>(use: (launcher: typeof LanguageServerLauncher.Service) => Effect.Effect<A, E>) =>
  Effect.runPromise(
    Effect.flatMap(LanguageServerLauncher, use).pipe(Effect.provide(layerChildProcessLauncher)),
  )

// The process may take long to start under load; a second report would follow the first closely.
const exitedOnce = async (calls: () => number) => {
  await expect.poll(calls, { timeout: 5_000 }).toBeGreaterThan(0)
  return new Promise<number>((resolve) => setTimeout(() => resolve(calls()), 300))
}

test("a process that exits reports it once", async () => {
  const { folder, file } = script("process.exit(0)")
  let exits = 0
  await run((launcher) =>
    launcher.spawn(file, folder, { onData: () => {}, onExit: () => void exits++ }),
  )

  expect(await exitedOnce(() => exits)).toBe(1)
})

test("a command that cannot start reports one exit and fails", async () => {
  let exits = 0
  const exit = await Effect.runPromiseExit(
    Effect.flatMap(LanguageServerLauncher, (launcher) =>
      launcher.spawn("/nonexistent/tsgo", "/", { onData: () => {}, onExit: () => void exits++ }),
    ).pipe(Effect.provide(layerChildProcessLauncher)),
  )

  expect(Exit.isFailure(exit)).toBe(true)
  expect(await exitedOnce(() => exits)).toBe(1)
})

test("a spawn interrupted before the process is handed over kills it", async () => {
  const { folder, file } = script("setInterval(() => {}, 1000)")
  let exits = 0
  await run((launcher) =>
    Effect.gen(function* () {
      const fiber = yield* Effect.forkChild(
        launcher.spawn(file, folder, { onData: () => {}, onExit: () => void exits++ }),
      )
      yield* Effect.yieldNow
      yield* Fiber.interrupt(fiber)
    }),
  )

  expect(await exitedOnce(() => exits)).toBe(1)
})

const outputOf = (body: string) =>
  run((launcher) =>
    Effect.gen(function* () {
      const { folder, file } = script(body)
      let output = ""
      yield* launcher.spawn(file, folder, {
        onData: (chunk) => void (output += chunk.toString()),
        onExit: () => {},
      })
      yield* Effect.promise(() =>
        expect.poll(() => output.endsWith("]"), { timeout: 5_000 }).toBe(true),
      )
      return output
    }),
  )

test("tsgo starts with a Go memory limit and at most 4 threads, unless the user set their own", async () => {
  const print =
    "process.stdout.write(JSON.stringify([process.env.GOMEMLIMIT, process.env.GOMAXPROCS]))"
  vi.stubEnv("GOMEMLIMIT", undefined)
  vi.stubEnv("GOMAXPROCS", undefined)
  const [limit, procs] = JSON.parse(await outputOf(print))
  vi.stubEnv("GOMEMLIMIT", "2GiB")
  vi.stubEnv("GOMAXPROCS", "8")
  const own = JSON.parse(await outputOf(print))
  vi.unstubAllEnvs()

  expect(limit).toBe("768MiB")
  expect(Number(procs)).toBeGreaterThanOrEqual(1)
  expect(Number(procs)).toBeLessThanOrEqual(4)
  expect(own).toEqual(["2GiB", "8"])
})

test("memory reads the resident size of each running process in one call, and skips those gone", async () => {
  const { folder, file } = script("setInterval(() => {}, 1000)")
  const memory = await run((launcher) =>
    Effect.gen(function* () {
      const first = yield* launcher.spawn(file, folder, { onData: () => {}, onExit: () => {} })
      const second = yield* launcher.spawn(file, folder, { onData: () => {}, onExit: () => {} })
      const both = yield* launcher.memory([first.pid, second.pid])
      yield* second.kill
      const one = yield* launcher.memory([first.pid, second.pid])
      yield* first.kill
      return { both, one, pids: [first.pid, second.pid] }
    }),
  )

  expect([...memory.both.keys()].sort((a, b) => a - b)).toEqual(
    [...memory.pids].sort((a, b) => a - b),
  )
  for (const kilobytes of memory.both.values()) expect(kilobytes).toBeGreaterThan(0)
  expect([...memory.one.keys()]).toEqual([memory.pids[0]])
})
