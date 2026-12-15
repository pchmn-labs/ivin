import type { Harnesses as HarnessList } from "@ivin/contracts/server"
import { Harnesses } from "@ivin/harness"
import { Effect } from "effect"
import { newSessionProvider } from "../../session/usecases/session-harness.ts"

export const listHarnesses = Effect.gen(function* () {
  const { providers } = yield* Harnesses
  const harnesses = yield* Effect.forEach(
    providers,
    (provider) => Effect.map(provider.program, (program) => ({ id: provider.id, program })),
    { concurrency: "unbounded" },
  )
  const list: HarnessList = { harnesses, default: (yield* newSessionProvider(null)).id }
  return list
})
