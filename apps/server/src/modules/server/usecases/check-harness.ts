import type { HarnessCheck } from "@ivin/contracts/server"
import { Effect } from "effect"
import { newSessionProvider } from "../../session/usecases/session-harness.ts"

export const checkHarness = Effect.gen(function* () {
  const provider = yield* newSessionProvider(null)
  const check: HarnessCheck = { id: provider.id, program: yield* provider.program }
  return check
})
