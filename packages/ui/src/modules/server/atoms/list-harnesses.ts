import { ServerRpcs } from "@ivin/contracts/server"
import { type Harness, UserHarness } from "@ivin/contracts/harness"
import type { HarnessCheck } from "@ivin/contracts/server"
import { Effect, Schema } from "effect"
import { Atom } from "effect/reactivity"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"
import { settingsAtom } from "../../setting/atoms/settings.ts"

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

// As text, so that a change to another setting leaves it equal.
const variablesOf = Atom.family((harness: Harness) =>
  Atom.readable((get) =>
    Schema.is(UserHarness)(harness) ? JSON.stringify(get(settingsAtom)[harness].env) : "",
  ),
)

// Null until the server answers, or when the harness is not installed or not run by this server.
export const runOptionsOf = Atom.family((harness: Harness) =>
  serverRuntime
    .atom((get) => {
      // A variable can change what the harness offers, such as the account it runs on.
      get(variablesOf(harness))
      return Effect.gen(function* () {
        const client = yield* rpcClient(ServerRpcs)
        return yield* client["server.getRunOptions"]({ harness })
      })
    })
    .pipe(Atom.keepAlive),
)
