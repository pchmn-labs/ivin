import { TerminalRpcs } from "@ivin/contracts/terminal"
import { Effect } from "effect"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"

export const renameTerminalAtom = serverRuntime.fn<{
  readonly terminalId: string
  readonly title: string | null
}>()(
  Effect.fnUntraced(function* (input) {
    const client = yield* rpcClient(TerminalRpcs)
    return yield* client["terminal.rename"](input)
  }),
)
