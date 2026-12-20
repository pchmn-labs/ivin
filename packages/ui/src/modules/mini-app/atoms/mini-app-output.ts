import { MiniAppRpcs } from "@ivin/contracts/mini-app"
import { Effect, Stream } from "effect"
import { Atom } from "effect/reactivity"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"
import { OUTPUT_LIMIT, runOfKey } from "../rules/run-key.ts"

export const miniAppOutputOf = Atom.family((key: string) =>
  serverRuntime.atom(
    Stream.unwrap(
      Effect.gen(function* () {
        const client = yield* rpcClient(MiniAppRpcs)
        return client["miniApp.output"](runOfKey(key)).pipe(
          Stream.scan(
            () => "",
            (output, event) =>
              event._tag === "reset" ? event.data : (output + event.data).slice(-OUTPUT_LIMIT),
          ),
        )
      }),
    ),
  ),
)
