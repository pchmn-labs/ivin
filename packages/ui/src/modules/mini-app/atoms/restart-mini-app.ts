import { Effect } from "effect"
import { ServerClient, serverRuntime } from "../../../core/server-client.ts"

export const restartMiniAppAtom = serverRuntime.fn<{
  readonly appId: string
  readonly folder?: string
  readonly projectPath?: string
}>()(
  Effect.fnUntraced(function* (input) {
    const client = yield* ServerClient
    yield* client["miniApp.restart"](input)
  }),
)
