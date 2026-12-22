import { PluginRpcs, type SlotContribution } from "@ivin/contracts/plugin"
import { Effect } from "effect"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"

export const reportContributionsAtom = serverRuntime.fn<ReadonlyArray<SlotContribution>>()(
  Effect.fnUntraced(function* (contributions) {
    const client = yield* rpcClient(PluginRpcs)
    yield* client["plugin.reportContributions"]({ contributions })
  }),
)
