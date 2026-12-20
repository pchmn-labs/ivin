import { MiniAppRpcs } from "@ivin/contracts/mini-app"
import { Effect, Stream } from "effect"
import { Atom } from "effect/reactivity"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"

// Not kept alive: the watch lasts while a view or the picker reads it.
export const miniAppsOf = Atom.family((projectPath: string | null) =>
  serverRuntime.atom(
    Stream.unwrap(
      Effect.gen(function* () {
        const client = yield* rpcClient(MiniAppRpcs)
        return client["miniApp.watch"]({ projectPath })
      }),
    ),
  ),
)
