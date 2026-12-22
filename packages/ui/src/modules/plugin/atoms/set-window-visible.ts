import { PluginRpcs } from "@ivin/contracts/plugin"
import { Effect } from "effect"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"

export const setWindowVisibleAtom = serverRuntime.fn<boolean>()(
  Effect.fnUntraced(function* (visible) {
    const client = yield* rpcClient(PluginRpcs)
    yield* client["plugin.setWindowVisible"]({ visible })
  }),
)
