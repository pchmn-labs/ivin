import { Effect } from "effect"
import { ServerClient, serverRuntime } from "../../../core/server-client.ts"

export const resizeTerminalAtom = serverRuntime.fn<{
  readonly terminalId: string
  readonly cols: number
  readonly rows: number
}>()(
  Effect.fnUntraced(function* (input) {
    const client = yield* ServerClient
    yield* client["terminal.resize"](input).pipe(Effect.ignore)
  }),
  { concurrent: true },
)
