import { MiniAppRpcs } from "@ivin/contracts/mini-app"
import { Effect } from "effect"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"

export const trustMiniAppAtom = serverRuntime.fn<{
  readonly appId: string
  readonly hash: string
}>()(
  Effect.fnUntraced(function* (input) {
    const client = yield* rpcClient(MiniAppRpcs)
    yield* client["miniApp.trust"](input)
  }),
)
