import { PluginRpcs } from "@ivin/contracts/plugin"
import { Effect } from "effect"
import { Atom } from "effect/reactivity"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"
import { pluginStatusAtom } from "./plugin-status.ts"

export interface PluginSwitch {
  readonly enabled: boolean
  readonly project?: string
}

// Without `project`, turns the plugin on in every project or off everywhere.
export const setPluginEnabledOf = Atom.family((id: string) =>
  serverRuntime.fn<PluginSwitch>()(
    Effect.fnUntraced(function* (change, get) {
      const client = yield* rpcClient(PluginRpcs)
      yield* client["plugin.setEnabled"]({ id, ...change })
      get.refresh(pluginStatusAtom)
    }),
    // A second click must not interrupt the first change.
    { concurrent: true },
  ),
)
