import { FileRpcs } from "@ivin/contracts/file"
import { Effect } from "effect"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"

export const copyEntryAtom = serverRuntime.fn<{
  readonly sessionId: string
  readonly folder?: string
  readonly from: string
  readonly to: string
}>()(
  Effect.fnUntraced(function* (input) {
    const client = yield* rpcClient(FileRpcs)
    return yield* client["file.copyEntry"](input)
  }),
)
