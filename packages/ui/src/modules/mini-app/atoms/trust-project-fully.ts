import { PluginRpcs } from "@ivin/contracts/plugin"
import { Effect } from "effect"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"

export const trustProjectFullyAtom = serverRuntime.fn<string>()(
  Effect.fnUntraced(function* (project) {
    const client = yield* rpcClient(PluginRpcs)
    yield* client["plugin.setFullTrust"]({ project, enabled: true })
  }),
)
