import { Effect } from "effect"
import { ServerClient, serverRuntime } from "../../../core/server-client.ts"

export const trustProjectFullyAtom = serverRuntime.fn<string>()(
  Effect.fnUntraced(function* (project) {
    const client = yield* ServerClient
    yield* client["plugin.setFullTrust"]({ project, enabled: true })
  }),
)
