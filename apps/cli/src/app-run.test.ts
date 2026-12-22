import type { MiniAppRun, MiniAppRunState } from "@ivin/contracts/mini-app"
import { Effect, Stream } from "effect"
import { expect, test } from "vitest"
import { settledRun } from "./app-run.ts"

const run = (state: MiniAppRunState): MiniAppRun => ({
  folder: "/p/.ivin/apps/demo",
  projectPath: null,
  sessionId: null,
  state,
})

const settle = (states: Stream.Stream<MiniAppRun>, output = "", seconds?: number) => {
  const said: string[] = []
  return Effect.runPromise(
    settledRun(
      "demo",
      states,
      Effect.succeed(output),
      (line) => void said.push(line),
      seconds,
    ).pipe(
      Effect.flip,
      Effect.map((error) => ({ error, result: null })),
      Effect.catch((result) => Effect.succeed({ error: null, result })),
      Effect.map((outcome) => ({ ...outcome, said })),
    ),
  )
}

test("a start returns once the run is running, with its address", async () => {
  const outcome = await settle(
    Stream.make(
      run({ _tag: "installing" }),
      run({ _tag: "starting", restarts: 0 }),
      run({ _tag: "running", port: 41_000 }),
    ),
  )

  expect(outcome.result).toMatchObject({
    ok: true,
    text: "demo: running at http://127.0.0.1:41000/ (/p/.ivin/apps/demo)",
    json: { name: "demo", port: 41_000, url: "http://127.0.0.1:41000/" },
  })
  expect(outcome.said).toEqual([
    "demo: installing its dependencies with pnpm install before it starts…",
  ])
})

test("a failed start prints the last lines of the output", async () => {
  const lines = Array.from({ length: 30 }, (_, i) => `line ${i}`).join("\n")
  const outcome = await settle(
    Stream.make(run({ _tag: "failed", reason: "pnpm install failed.", restarts: 0 })),
    `${lines}\n`,
  )

  expect(outcome.error).toMatchObject({ _tag: "CommandFailed", reason: "appFailed" })
  expect(outcome.error?.message).toContain("failed after 0 restarts: pnpm install failed.")
  expect(outcome.error?.message).toContain("line 10\n")
  expect(outcome.error?.message).toMatch(/line 29$/)
  expect(outcome.error?.message).not.toContain("line 9\n")
})

test("a start that never settles says what it still waits for", async () => {
  const outcome = await settle(
    Stream.concat(Stream.make(run({ _tag: "installing" })), Stream.never),
    "",
    0.05,
  )

  expect(outcome.error).toMatchObject({ reason: "notReady" })
  expect(outcome.error?.message).toContain("demo is still installing after 0.05 s")
})
