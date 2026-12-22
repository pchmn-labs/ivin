import { Harnesses } from "@ivin/harness"
import { Effect } from "effect"

export const forgetFolder = (folder: string) =>
  Effect.gen(function* () {
    const { providers } = yield* Harnesses
    yield* Effect.forEach(providers, (provider) => provider.forgetFolder(folder), {
      discard: true,
    })
  })
