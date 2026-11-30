import { execFile, spawn } from "node:child_process"
import { Effect, Layer } from "effect"
import { parseRssKilobytes } from "../rules/process-memory.ts"
import {
  LanguageServerLauncher,
  LanguageServerSpawnFailed,
} from "../usecases/language-server-process.ts"

const KILL_GRACE = "500 millis"

export const layerChildProcessLauncher = Layer.succeed(LanguageServerLauncher)({
  spawn: (command, cwd, { onData, onExit }) =>
    Effect.callback<ReturnType<typeof spawn>, LanguageServerSpawnFailed>((resume) => {
      let exited = false
      const exitOnce = () => {
        if (exited) return
        exited = true
        onExit()
      }
      const child = spawn(command, ["--lsp", "--stdio"], {
        cwd,
        stdio: ["pipe", "pipe", "ignore"],
      })
      child.once("spawn", () => resume(Effect.succeed(child)))
      child.once("error", (error) => {
        resume(Effect.fail(new LanguageServerSpawnFailed({ message: error.message })))
        exitOnce()
      })
      child.stdout?.on("data", onData)
      child.stdin?.on("error", () => {})
      child.once("exit", exitOnce)
      // Only runs when interrupted before the child is handed over.
      return Effect.sync(() => void child.kill("SIGKILL"))
    }).pipe(
      Effect.map((child) => {
        const exited = new Promise<void>((resolve) => child.once("exit", () => resolve()))
        return {
          write: (data) =>
            Effect.sync(() => {
              if (child.stdin?.writable) child.stdin.write(data)
            }),
          memory: Effect.promise(
            () =>
              new Promise<number | null>((resolve) =>
                execFile("ps", ["-o", "rss=", "-p", String(child.pid)], (error, stdout) =>
                  resolve(error === null ? parseRssKilobytes(stdout) : null),
                ),
              ),
          ),
          kill: Effect.gen(function* () {
            if (child.exitCode !== null || child.signalCode !== null) return
            child.kill("SIGTERM")
            yield* Effect.race(
              Effect.promise(() => exited),
              Effect.sleep(KILL_GRACE),
            )
            child.kill("SIGKILL")
          }),
        }
      }),
    ),
})
