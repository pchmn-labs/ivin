import type { Harnesses as HarnessList, HarnessInfo } from "@ivin/contracts/server"
import { Harnesses } from "@ivin/harness"
import { Effect } from "effect"
import { newSessionProvider } from "../../session/usecases/session-harness.ts"

export const listHarnesses = Effect.gen(function* () {
  const { providers } = yield* Harnesses
  const harnesses = yield* Effect.forEach(
    providers,
    (provider) =>
      Effect.gen(function* () {
        const program = yield* provider.program
        const installed = program === null || program.path !== null
        const info: HarnessInfo = {
          id: provider.id,
          program,
          runOptions: installed ? yield* provider.runOptions : null,
        }
        return info
      }),
    { concurrency: "unbounded" },
  )
  const list: HarnessList = { harnesses, default: (yield* newSessionProvider(null)).id }
  return list
})
