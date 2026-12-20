import { FileRpcs } from "@ivin/contracts/file"
import { Effect } from "effect"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"

export const discardChangesAtom = serverRuntime.fn<{
  readonly sessionId: string
  readonly paths: ReadonlyArray<string>
}>()(
  Effect.fnUntraced(function* ({ sessionId, paths }) {
    const client = yield* rpcClient(FileRpcs)
    return yield* client["file.discardChanges"]({ sessionId, paths })
  }),
)
