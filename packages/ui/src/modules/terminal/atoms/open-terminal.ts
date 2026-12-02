import { Effect } from "effect"
import { ServerClient, serverRuntime } from "../../../core/server-client.ts"

export const openTerminalAtom = serverRuntime.fn<{
  readonly sessionId: string
  readonly folder?: string
  readonly cols: number
  readonly rows: number
}>()(
  Effect.fnUntraced(function* (input) {
    const client = yield* ServerClient
    return yield* client["terminal.open"](input)
  }),
)
