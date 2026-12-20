import { TerminalRpcs } from "@ivin/contracts/terminal"
import { Effect } from "effect"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"

// Concurrent, so the next keys never interrupt the call of the ones before; mounted by the screen that sends them.
export const writeTerminalAtom = serverRuntime.fn<{
  readonly terminalId: string
  readonly data: string
}>()(
  Effect.fnUntraced(function* (input) {
    const client = yield* rpcClient(TerminalRpcs)
    yield* client["terminal.write"](input).pipe(Effect.ignore)
  }),
  { concurrent: true },
)
