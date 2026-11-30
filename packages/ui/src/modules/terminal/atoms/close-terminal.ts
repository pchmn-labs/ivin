import { Effect } from "effect"
import { ServerClient, serverRuntime } from "../../../core/server-client.ts"

export const closeTerminalAtom = serverRuntime.fn<{ readonly terminalId: string }>()(
  Effect.fnUntraced(function* (input) {
    const client = yield* ServerClient
    yield* client["terminal.close"](input)
  }),
)
