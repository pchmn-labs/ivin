import { ServerRpcs } from "@ivin/contracts/server"
import { type Harness } from "@ivin/contracts/harness"
import type { HarnessCheck } from "@ivin/contracts/server"
import { Effect } from "effect"
import { Atom } from "effect/reactivity"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"

export const listHarnessesAtom = serverRuntime
  .atom(
    Effect.gen(function* () {
      const client = yield* rpcClient(ServerRpcs)
      return yield* client["server.listHarnesses"]()
    }),
  )
  .pipe(Atom.keepAlive)

// A harness that runs no program counts as installed.
export const isInstalled = ({ program }: HarnessCheck) => program === null || program.path !== null

// Null until the server answers, or when the harness is not installed or not run by this server.
export const runOptionsOf = Atom.family((harness: Harness) =>
  serverRuntime
    .atom(
      Effect.gen(function* () {
        const client = yield* rpcClient(ServerRpcs)
        return yield* client["server.getRunOptions"]({ harness })
      }),
    )
    .pipe(Atom.keepAlive),
)
