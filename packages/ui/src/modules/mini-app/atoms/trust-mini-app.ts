import { Effect } from "effect"
import { ServerClient, serverRuntime } from "../../../core/server-client.ts"

export const trustMiniAppAtom = serverRuntime.fn<{
  readonly appId: string
  readonly hash: string
}>()(
  Effect.fnUntraced(function* (input) {
    const client = yield* ServerClient
    yield* client["miniApp.trust"](input)
  }),
)
