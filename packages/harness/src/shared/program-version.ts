import { spawn } from "node:child_process"
import { tmpdir } from "node:os"
import { Duration, Effect } from "effect"
import { HarnessError } from "./harness-provider.ts"
import { stopGroup } from "./stop-group.ts"

const VERSION_TIMEOUT: Duration.Input = "15 seconds"
const REQUEST_TIMEOUT_MS = 15_000
const UPDATE_TIMEOUT: Duration.Input = "10 minutes"
const OUTPUT_LIMIT = 1 << 16
const VERSION = /\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?/

const run = (
  command: string,
  args: readonly string[],
  timeout: Duration.Input,
  env: NodeJS.ProcessEnv,
) =>
  Effect.callback<string, HarnessError>((resume) => {
    const child = spawn(command, args, {
      cwd: tmpdir(),
      env,
      // No terminal to answer in, so a program that asks a question ends instead of waiting.
      stdio: ["ignore", "pipe", "pipe"],
      detached: true,
    })
    let output = ""
    const keep = (chunk: string) => {
      output = (output + chunk).slice(-OUTPUT_LIMIT)
    }
    child.stdout.setEncoding("utf8").on("data", keep)
    child.stderr.setEncoding("utf8").on("data", keep)
    child.once("error", (error) =>
      resume(Effect.fail(new HarnessError({ message: error.message, cause: error }))),
    )
    child.once("close", (code) =>
      resume(
        code === 0
          ? Effect.succeed(output)
          : Effect.fail(
              new HarnessError({
                message: `${command} ${args.join(" ")} exited with ${code}: ${output.trim()}`,
              }),
            ),
      ),
    )
    return Effect.sync(() => stopGroup(child))
  }).pipe(
    Effect.timeoutOrElse({
      duration: timeout,
      orElse: () =>
        Effect.fail(
          new HarnessError({
            message: `${command} ${args.join(" ")} did not end within ${Duration.format(Duration.fromInputUnsafe(timeout))}`,
          }),
        ),
    }),
  )

export const readInstalledVersion = (command: string, env = process.env) =>
  Effect.flatMap(run(command, ["--version"], VERSION_TIMEOUT, env), (output) => {
    const version = VERSION.exec(output)?.[0]
    return version === undefined
      ? Effect.fail(new HarnessError({ message: `${command} --version named no version` }))
      : Effect.succeed(version)
  })

export const runUpdate = (command: string, args: readonly string[], env = process.env) =>
  Effect.asVoid(run(command, args, UPDATE_TIMEOUT, env))

// The string under `key` of the JSON object at `url`.
export const fetchVersion = (url: string, key = "version") =>
  Effect.tryPromise({
    try: async (signal) => {
      const response = await fetch(url, {
        headers: { accept: "application/json" },
        signal: AbortSignal.any([signal, AbortSignal.timeout(REQUEST_TIMEOUT_MS)]),
      })
      if (!response.ok) throw new Error(`${url} answered ${response.status}`)
      const version = ((await response.json()) as Record<string, unknown> | null)?.[key]
      if (typeof version !== "string") throw new Error(`${url} has no "${key}"`)
      return version
    },
    catch: (error) => new HarnessError({ message: String(error), cause: error }),
  })
