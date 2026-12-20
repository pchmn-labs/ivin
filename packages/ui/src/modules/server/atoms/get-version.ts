import { ServerRpcs } from "@ivin/contracts/server"
import { Effect } from "effect"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"

export const getVersionAtom = serverRuntime.atom(
  Effect.gen(function* () {
    const client = yield* rpcClient(ServerRpcs)
    const { version } = yield* client["server.getVersion"]()
    return version
  }),
)
