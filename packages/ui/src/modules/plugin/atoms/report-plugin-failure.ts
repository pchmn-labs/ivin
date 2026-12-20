import { PluginRpcs, type PluginFailure } from "@ivin/contracts/plugin"
import { Effect } from "effect"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"

export const reportPluginFailureAtom = serverRuntime.fn<PluginFailure>()(
  Effect.fnUntraced(function* (failure) {
    const client = yield* rpcClient(PluginRpcs)
    yield* client["plugin.reportFailure"](failure)
  }),
)
