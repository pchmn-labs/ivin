import { FileRpcs } from "@ivin/contracts/file"
import { Effect } from "effect"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"

export const createFolderAtom = serverRuntime.fn<{
  readonly sessionId: string
  readonly folder?: string
  readonly path: string
}>()(
  Effect.fnUntraced(function* (input) {
    const client = yield* rpcClient(FileRpcs)
    return yield* client["file.createFolder"](input)
  }),
)
