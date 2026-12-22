import { type ChildProcess, spawn } from "node:child_process"
import { chmod, mkdir, writeFile } from "node:fs/promises"
import { createServer, connect } from "node:net"
import { join } from "node:path"
import { Effect, Layer } from "effect"
import { runPnpm } from "../../plugin/adapters/pnpm.ts"
import { MiniAppLauncher, MiniAppSpawnFailed } from "../usecases/mini-app-launcher.ts"

const KILL_GRACE = "3 seconds"

const alive = new Set<number>()
const killGroup = (pid: number, signal: NodeJS.Signals) => {
  try {
    process.kill(-pid, signal)
  } catch {
    // The group is already gone.
  }
}
// Backstop for a server that exits without closing its scopes.
process.on("exit", () => {
  for (const pid of alive) killGroup(pid, "SIGKILL")
})

const installs = new Set<ChildProcess>()
process.on("exit", () => {
  for (const child of installs) child.kill("SIGKILL")
})

const shell = (script: string) => `#!/bin/sh\n${script}\n`
const quoted = (text: string) => `'${text.replaceAll("'", `'\\''`)}'`

// Written once per server start: the executable path changes when the app updates.
const writeShims = async (folder: string, pnpmFolder: string) => {
  await mkdir(folder, { recursive: true })
  const shims = {
    node: `ELECTRON_RUN_AS_NODE=1 exec ${quoted(process.execPath)} "$@"`,
    pnpm: `ELECTRON_RUN_AS_NODE=1 exec ${quoted(process.execPath)} ${quoted(join(pnpmFolder, "bin", "pnpm.mjs"))} "$@"`,
  }
  for (const [name, script] of Object.entries(shims)) {
    await writeFile(join(folder, name), shell(script))
    await chmod(join(folder, name), 0o755)
  }
}

// The port a listener got on 127.0.0.1, closed again; rejects when `port` is taken.
const listenOnce = (port: number) =>
  new Promise<number>((resolve, reject) => {
    const server = createServer()
    server.once("error", reject)
    server.listen(port, "127.0.0.1", () => {
      const { port: got } = server.address() as { port: number }
      server.close(() => resolve(got))
    })
  })

export const layerChildMiniAppLauncher = (ivinHome: string, pnpmFolder: string) => {
  const shimFolder = join(ivinHome, "cache", "mini-app-bin")
  let shims: Promise<void> | null = null
  return Layer.succeed(MiniAppLauncher)({
    spawn: (command, cwd, port, { onData, onExit }, extraEnv) =>
      Effect.gen(function* () {
        shims ??= writeShims(shimFolder, pnpmFolder)
        yield* Effect.tryPromise({
          try: () => shims!,
          catch: (error) => new MiniAppSpawnFailed({ message: String(error) }),
        })
        return yield* Effect.callback<ReturnType<typeof spawn>, MiniAppSpawnFailed>((resume) => {
          let exited = false
          const exitOnce = (code: number | null) => {
            if (exited) return
            exited = true
            if (child.pid !== undefined) {
              alive.delete(child.pid)
              // Children the shell left behind are still in its group.
              killGroup(child.pid, "SIGKILL")
            }
            onExit(code)
          }
          const child = spawn("/bin/sh", ["-c", command], {
            cwd,
            detached: true,
            stdio: ["ignore", "pipe", "pipe"],
            env: {
              ...process.env,
              ...extraEnv,
              PORT: String(port),
              ELECTRON_RUN_AS_NODE: "1",
              PATH: `${shimFolder}:${process.env["PATH"] ?? ""}`,
            },
          })
          child.once("spawn", () => {
            if (child.pid !== undefined) alive.add(child.pid)
            resume(Effect.succeed(child))
          })
          child.once("error", (error) => {
            resume(Effect.fail(new MiniAppSpawnFailed({ message: error.message })))
            exitOnce(null)
          })
          child.stdout?.setEncoding("utf8").on("data", onData)
          child.stderr?.setEncoding("utf8").on("data", onData)
          child.once("exit", (code) => exitOnce(code))
          return Effect.sync(() => {
            if (child.pid !== undefined) killGroup(child.pid, "SIGKILL")
          })
        })
      }).pipe(
        Effect.map((child) => {
          const exited = new Promise<void>((resolve) => child.once("exit", () => resolve()))
          return {
            kill: Effect.gen(function* () {
              const pid = child.pid
              if (pid === undefined) return
              if (child.exitCode === null && child.signalCode === null) {
                killGroup(pid, "SIGTERM")
                yield* Effect.race(
                  Effect.promise(() => exited),
                  Effect.sleep(KILL_GRACE),
                )
              }
              killGroup(pid, "SIGKILL")
            }),
          }
        }),
      ),
    freePort: (preferred) =>
      Effect.promise(async () => {
        if (preferred !== null) {
          const kept = await listenOnce(preferred).catch(() => null)
          if (kept !== null) return kept
        }
        return listenOnce(0)
      }),
    portAccepts: (port) =>
      Effect.promise(
        () =>
          new Promise<boolean>((resolve) => {
            const socket = connect({ port, host: "127.0.0.1" })
            socket.once("connect", () => {
              socket.destroy()
              resolve(true)
            })
            socket.once("error", () => {
              socket.destroy()
              resolve(false)
            })
          }),
      ),
    install: (folder, onOutput) =>
      Effect.sync(() => {
        let child: ChildProcess | null = null
        // The lockfile is part of the trusted content: an install that rewrote it would ask for trust again.
        const args = ["install", "--frozen-lockfile", "--ignore-pnpmfile"]
        const done = runPnpm(pnpmFolder, ivinHome, folder, args, {
          onSpawn: (started) => {
            child = started
            installs.add(started)
            started.once("exit", () => installs.delete(started))
          },
        }).then(({ ok, output }) => {
          onOutput(output.trim() === "" ? "" : `${output.trim()}\n`)
          return ok
        })
        return {
          done: Effect.promise(() => done),
          kill: Effect.gen(function* () {
            const started = child
            if (started === null || started.exitCode !== null || started.signalCode !== null) return
            started.kill("SIGTERM")
            yield* Effect.race(
              Effect.promise(() => done),
              Effect.sleep(KILL_GRACE),
            )
            started.kill("SIGKILL")
          }),
        }
      }),
  })
}
