import { TerminalRpcs } from "@ivin/contracts/terminal"
import { Effect } from "effect"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"

export const closeTerminalAtom = serverRuntime.fn<{ readonly terminalId: string }>()(
  Effect.fnUntraced(function* (input) {
    const client = yield* rpcClient(TerminalRpcs)
    yield* client["terminal.close"](input)
  }),
)
