import { spawn } from "node:child_process"
import type { Duration } from "effect"
import { Effect } from "effect"
import type { ProcessExit } from "../rules/describe-exit.ts"

const STDERR_LIMIT = 8_192

export interface AgentCommandLine {
  readonly command: string
  readonly args: readonly string[]
}

// A negative pid signals the group the child leads, with the shells and servers it started.
export const signalGroup = (pid: number, signal: NodeJS.Signals) => {
  try {
    process.kill(-pid, signal)
  } catch {}
}

export const spawnAgent = (
  { command, args }: AgentCommandLine,
  cwd: string,
  env: Readonly<Record<string, string>>,
) => {
  const child = spawn(command, args, {
    cwd,
    env: { ...process.env, ...env },
    stdio: ["pipe", "pipe", "pipe"],
    detached: true,
  })
  let stderr = ""
  child.stderr.setEncoding("utf8")
  child.stderr.on("data", (chunk: string) => {
    stderr = (stderr + chunk).slice(-STDERR_LIMIT)
  })
  const exited = new Promise<ProcessExit>((resolve) => {
    child.once("error", (error) => {
      // A process that never started leaves stdout open, which would leave requests waiting.
      child.stdout.destroy()
      resolve({ error })
    })
    child.once("close", (code, signal) => resolve({ code, signal }))
  })
  const started = new Promise<ProcessExit | undefined>((resolve) => {
    child.once("spawn", () => resolve(undefined))
    child.once("error", (error) => resolve({ error }))
  })
  // A failed write (the process is gone) is reported by `exited`; an unhandled stream error would crash the app.
  child.stdin.on("error", () => {})
  return { child, exited, started, stderr: () => stderr.trim() }
}

export type AgentProcess = ReturnType<typeof spawnAgent>

export const stopAgent = ({ child, exited }: AgentProcess, killGrace: Duration.Input) =>
  Effect.gen(function* () {
    child.stdin.destroy()
    // Without a pid, signalling -pid would hit this whole process group.
    const pid = child.pid
    if (pid === undefined) return
    signalGroup(pid, "SIGTERM")
    // A process that ignores SIGTERM must not hold the finalizer or outlive the app.
    yield* Effect.promise(() => exited).pipe(Effect.timeout(killGrace), Effect.ignore)
    // Children that outlived the leader, or ignored SIGTERM, die here.
    signalGroup(pid, "SIGKILL")
  })
