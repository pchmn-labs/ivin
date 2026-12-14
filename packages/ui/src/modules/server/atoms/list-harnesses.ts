import type { Harness } from "@ivin/contracts/harness"
import type { Harnesses } from "@ivin/contracts/server"
import type { HarnessRunOptions } from "@ivin/contracts/session"
import { Effect } from "effect"
import { Atom } from "effect/reactivity"
import { ServerClient, serverRuntime } from "../../../core/server-client.ts"

export const listHarnessesAtom = serverRuntime
  .atom(
    Effect.gen(function* () {
      const client = yield* ServerClient
      return yield* client["server.listHarnesses"]()
    }),
  )
  .pipe(Atom.keepAlive)

// Null until the server answers, or when the harness is not installed or not run by this server.
export const offeredRunOptions = (
  list: Harnesses | null,
  harness: Harness,
): HarnessRunOptions | null => list?.harnesses.find(({ id }) => id === harness)?.runOptions ?? null
