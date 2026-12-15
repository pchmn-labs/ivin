import type { Harness } from "@ivin/contracts/harness"
import { Harnesses } from "@ivin/harness"
import { Effect } from "effect"

export const getRunOptions = (harness: Harness) =>
  Effect.gen(function* () {
    const harnesses = yield* Harnesses
    const provider = harnesses.of(harness)
    if (provider === null || !(yield* harnesses.installed(provider))) return null
    return yield* provider.runOptions
  })
