import { spawn } from "node:child_process"
import { tmpdir } from "node:os"
import { Duration, Effect } from "effect"
import { HarnessError } from "../../../shared/harness-provider.ts"
import { signalGroup } from "../../acp/adapters/agent-process.ts"
import { completeTextArgs, printResultOf } from "../rules/print-output.ts"

const STDOUT_LIMIT = 1 << 20

export const completeTextWithAgy = (prompt: string, timeout: Duration.Input) =>
  Effect.acquireUseRelease(
    // A folder with no project, so no AGENTS.md or project rules come along.
    Effect.sync(() =>
      spawn("agy", completeTextArgs(prompt), {
        cwd: tmpdir(),
        stdio: ["ignore", "pipe", "pipe"],
        detached: true,
      }),
    ),
    (child) =>
      Effect.callback<string, HarnessError>((resume) => {
        let stdout = ""
        child.stdout.setEncoding("utf8")
        child.stdout.on("data", (chunk: string) => {
          if (stdout.length < STDOUT_LIMIT) stdout += chunk
        })
        child.stderr.resume()
        child.once("error", (error) =>
          resume(Effect.fail(new HarnessError({ message: error.message, cause: error }))),
        )
        child.once("close", () => {
          const result = printResultOf(stdout)
          resume(
            result.ok
              ? Effect.succeed(result.text)
              : Effect.fail(new HarnessError({ message: result.message })),
          )
        })
      }).pipe(
        Effect.timeoutOrElse({
          duration: timeout,
          orElse: () =>
            Effect.fail(
              new HarnessError({
                message: `Antigravity did not answer within ${Duration.format(Duration.fromInputUnsafe(timeout))}`,
              }),
            ),
        }),
      ),
    (child) =>
      Effect.sync(() => {
        if (child.pid !== undefined && child.exitCode === null) signalGroup(child.pid, "SIGTERM")
      }),
  )
