import { Effect } from "effect"
import { ServerClient, serverRuntime } from "../../../core/server-client.ts"

export const startMiniAppEditAtom = serverRuntime.fn<{
  readonly appId: string
  readonly sessionId: string
}>()(
  Effect.fnUntraced(function* (input) {
    const client = yield* ServerClient
    yield* client["miniApp.startEdit"](input)
  }),
)
