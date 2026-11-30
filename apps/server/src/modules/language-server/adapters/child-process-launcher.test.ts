import { Effect, Exit, Fiber } from "effect"
import { chmodSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { expect, test } from "vitest"
import { LanguageServerLauncher } from "../usecases/language-server-process.ts"
import { layerChildProcessLauncher } from "./child-process-launcher.ts"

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

const exitedOnce = (calls: () => number) =>
  new Promise<number>((resolve) => setTimeout(() => resolve(calls()), 300))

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
