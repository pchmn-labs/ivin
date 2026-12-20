import { MiniAppRpcs } from "@ivin/contracts/mini-app"
import { Effect } from "effect"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"

export const restartMiniAppAtom = serverRuntime.fn<{
  readonly appId: string
  readonly folder?: string
  readonly projectPath?: string
}>()(
  Effect.fnUntraced(function* (input) {
    const client = yield* rpcClient(MiniAppRpcs)
    yield* client["miniApp.restart"](input)
  }),
)
