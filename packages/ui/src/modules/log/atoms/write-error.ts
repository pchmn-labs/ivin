import { LogRpcs, type ErrorReport } from "@ivin/contracts/log"
import { Effect } from "effect"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"

export const writeErrorAtom = serverRuntime.fn<ErrorReport>()(
  Effect.fnUntraced(function* (report) {
    const client = yield* rpcClient(LogRpcs)
    yield* client["log.writeError"](report)
  }),
)
