import { Effect } from "effect"
import { ServerClient, serverRuntime } from "../../../core/server-client.ts"

export const renameTerminalAtom = serverRuntime.fn<{
  readonly terminalId: string
  readonly title: string | null
}>()(
  Effect.fnUntraced(function* (input) {
    const client = yield* ServerClient
    return yield* client["terminal.rename"](input)
  }),
)
