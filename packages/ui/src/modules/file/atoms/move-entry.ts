import { Effect } from "effect"
import { ServerClient, serverRuntime } from "../../../core/server-client.ts"

export const moveEntryAtom = serverRuntime.fn<{
  readonly sessionId: string
  readonly folder?: string
  readonly from: string
  readonly to: string
}>()(
  Effect.fnUntraced(function* (input) {
    const client = yield* ServerClient
    return yield* client["file.moveEntry"](input)
  }),
)
