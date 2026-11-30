import { accessSync, chmodSync, constants, existsSync, statSync } from "node:fs"
import { createRequire } from "node:module"
import { dirname, join } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"
import { Effect, Layer } from "effect"
import type * as NodePty from "node-pty"
import { Pty, PtySpawnFailed, type PtyProcess } from "../usecases/pty.ts"

const KILL_GRACE = "500 millis"

const failed = (error: unknown) =>
  new PtySpawnFailed({ message: error instanceof Error ? error.message : String(error) })

// The bundle ships node-pty beside it, outside `node_modules`; unbundled (tests, dev) it resolves from there.
const shippedFolder = () => {
  const folder = join(dirname(fileURLToPath(import.meta.url)), "node-pty")
  return existsSync(join(folder, "package.json")) ? folder : null
}

const allowHelper = (folder: string) => {
  // node-pty itself looks for the helper outside the asar archive.
  const real = folder.replace("app.asar", "app.asar.unpacked")
  for (const native of ["build/Release", `prebuilds/${process.platform}-${process.arch}`]) {
    try {
      chmodSync(join(real, native, "spawn-helper"), 0o755)
    } catch {}
  }
}

const loadNodePty = Effect.tryPromise({
  try: async () => {
    const shipped = shippedFolder()
    allowHelper(shipped ?? dirname(createRequire(import.meta.url).resolve("node-pty/package.json")))
    return shipped === null
      ? await import("node-pty")
      : ((await import(pathToFileURL(join(shipped, "lib", "index.js")).href)) as typeof NodePty)
  },
  catch: failed,
})

// On Linux node-pty reports a missing shell as output and an exit, which reads as a shell that ran.
const checkLaunchable = (command: string, cwd: string) => {
  if (!statSync(cwd).isDirectory()) throw new Error(`${cwd} is not a folder`)
  if (command.includes("/")) accessSync(command, constants.X_OK)
}

const signalGroup = (pid: number, signal: NodeJS.Signals) => {
  try {
    process.kill(-pid, signal)
  } catch {}
}

const processOf = (pty: NodePty.IPty, exited: Promise<void>): PtyProcess => ({
  write: (data) =>
    Effect.sync(() => {
      try {
        pty.write(data)
      } catch {}
    }),
  resize: (cols, rows) =>
    Effect.sync(() => {
      try {
        pty.resize(Math.max(1, cols), Math.max(1, rows))
      } catch {}
    }),
  foreground: Effect.sync(() => {
    try {
      return pty.process
    } catch {
      return ""
    }
  }),
  kill: Effect.gen(function* () {
    signalGroup(pty.pid, "SIGHUP")
    yield* Effect.race(
      Effect.promise(() => exited),
      Effect.sleep(KILL_GRACE),
    )
    signalGroup(pty.pid, "SIGKILL")
  }),
})

export const layerNodePty = Layer.effect(Pty)(
  Effect.gen(function* () {
    const load = yield* Effect.cached(loadNodePty)
    return {
      spawn: (options, { onData, onExit }) =>
        Effect.gen(function* () {
          const { spawn } = yield* load
          let markExited = () => {}
          const exited = new Promise<void>((resolve) => (markExited = resolve))
          const pty = yield* Effect.try({
            try: () => {
              checkLaunchable(options.command, options.cwd)
              return spawn(options.command, [...options.args], {
                name: "xterm-256color",
                cwd: options.cwd,
                env: options.env,
                cols: Math.max(1, options.cols),
                rows: Math.max(1, options.rows),
              })
            },
            catch: failed,
          })
          pty.onData(onData)
          pty.onExit(({ exitCode, signal }) => {
            markExited()
            onExit(signal ? null : exitCode)
          })
          return processOf(pty, exited)
        }),
    }
  }),
)
