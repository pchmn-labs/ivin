import { Effect } from "effect"
import { ServerClient, serverRuntime } from "../../../core/server-client.ts"
import { pluginStatusAtom } from "./plugin-status.ts"

// Without `project`, turns the plugin on in every project or off everywhere.
export const setPluginEnabledAtom = serverRuntime.fn<{
  readonly id: string
  readonly enabled: boolean
  readonly project?: string
}>()(
  Effect.fnUntraced(function* (input, get) {
    const client = yield* ServerClient
    yield* client["plugin.setEnabled"](input)
    get.refresh(pluginStatusAtom)
  }),
)
