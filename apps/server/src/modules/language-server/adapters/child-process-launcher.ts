import { execFile, spawn } from "node:child_process"
import { availableParallelism } from "node:os"
import { Effect, Layer } from "effect"
import { parseRssByPid } from "../rules/process-memory.ts"
import {
  LanguageServerLauncher,
  LanguageServerSpawnFailed,
} from "../usecases/language-server-process.ts"

const KILL_GRACE = "500 millis"
const GO_MEMORY_LIMIT = "768MiB"
const GO_MAX_PROCS = 4

// Without a limit, Go lets its heap double before collecting, in each worktree's tsgo.
const goRuntimeEnv = (env: NodeJS.ProcessEnv): NodeJS.ProcessEnv => ({
  ...env,
  GOMEMLIMIT: env.GOMEMLIMIT ?? GO_MEMORY_LIMIT,
  GOMAXPROCS: env.GOMAXPROCS ?? String(Math.min(availableParallelism(), GO_MAX_PROCS)),
})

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
        env: goRuntimeEnv(process.env),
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
          pid: child.pid!,
          write: (data) =>
            Effect.sync(() => {
              if (child.stdin?.writable) child.stdin.write(data)
            }),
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
  memory: (pids) =>
    pids.length === 0
      ? Effect.succeed(new Map())
      : Effect.promise(
          () =>
            new Promise<ReadonlyMap<number, number>>((resolve) =>
              // `ps` exits with an error when one of the pids is gone, and still prints the others.
              execFile("ps", ["-o", "pid=,rss=", "-p", pids.join(",")], (_error, stdout) =>
                resolve(parseRssByPid(stdout)),
              ),
            ),
        ),
})
