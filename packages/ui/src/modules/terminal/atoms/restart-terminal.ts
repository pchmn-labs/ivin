import { Effect } from "effect"
import { ServerClient, serverRuntime } from "../../../core/server-client.ts"

export const restartTerminalAtom = serverRuntime.fn<{
  readonly terminalId: string
  readonly cols: number
  readonly rows: number
}>()(
  Effect.fnUntraced(function* (input) {
    const client = yield* ServerClient
    return yield* client["terminal.restart"](input)
  }),
)
