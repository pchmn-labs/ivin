import { HarnessProvider, layerScripted, scriptedRunOptions } from "@ivin/harness"
import { Effect } from "effect"
import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { expect, test } from "vitest"
import { makeKnownRunOptions } from "./fs-known-run-options.ts"

const renamed = (name: string) => ({
  ...scriptedRunOptions,
  model: {
    ...scriptedRunOptions.model,
    values: [{ ...scriptedRunOptions.model.values[0]!, name }],
  },
})

const launch = (file: string, listed: ReturnType<typeof renamed>, counter: { asked: number }) => {
  const known = makeKnownRunOptions(file)
  const layer = known.layer(
    layerScripted([], {
      runOptions: listed,
      beforeRunOptions: Effect.sync(() => void counter.asked++),
    }),
  )
  return { layer, refresh: known.refresh("scripted") }
}

test("a launch answers with the run options the last one listed, until a refresh lists them again", async () => {
  const file = join(mkdtempSync(join(tmpdir(), "ivin-run-options-")), "cache", "run-options.json")
  const runOptions = Effect.gen(function* () {
    return yield* (yield* HarnessProvider).runOptions
  })

  const first = { asked: 0 }
  const firstLaunch = launch(file, renamed("first"), first)
  const firstAnswer = await Effect.runPromise(runOptions.pipe(Effect.provide(firstLaunch.layer)))
  expect(firstAnswer).toEqual(renamed("first"))
  expect(first.asked).toBe(1)

  const second = { asked: 0 }
  const secondLaunch = launch(file, renamed("second"), second)
  const [known, refreshed] = await Effect.runPromise(
    Effect.gen(function* () {
      const known = yield* runOptions
      yield* secondLaunch.refresh
      return [known, yield* runOptions]
    }).pipe(Effect.provide(secondLaunch.layer)),
  )
  expect(known).toEqual(renamed("first"))
  expect(refreshed).toEqual(renamed("second"))
  expect(second.asked).toBe(2)
})
