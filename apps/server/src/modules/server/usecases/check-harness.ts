import type { HarnessCheck } from "@ivin/contracts/server"
import { HarnessProvider } from "@ivin/harness"
import { Effect } from "effect"

export const checkHarness = Effect.gen(function* () {
  const harness = yield* HarnessProvider
  const check: HarnessCheck = { id: harness.id, program: yield* harness.program }
  return check
})
