import { MiniAppRpcs } from "@ivin/contracts/mini-app"
import { Effect, Stream } from "effect"
import { Atom } from "effect/reactivity"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"
import { runOfKey } from "../rules/run-key.ts"

// The subscription is the hold: the run stops after the last reader unmounts. "" holds nothing.
export const attachedRunOf = Atom.family((key: string) =>
  serverRuntime.atom(
    key === ""
      ? Stream.empty
      : Stream.unwrap(
          Effect.gen(function* () {
            const client = yield* rpcClient(MiniAppRpcs)
            return client["miniApp.attach"](runOfKey(key))
          }),
        ),
  ),
)
