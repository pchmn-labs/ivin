import { Effect } from "effect"
import { ServerClient, serverRuntime } from "../../../core/server-client.ts"

export const createFolderAtom = serverRuntime.fn<{
  readonly sessionId: string
  readonly folder?: string
  readonly path: string
}>()(
  Effect.fnUntraced(function* (input) {
    const client = yield* ServerClient
    return yield* client["file.createFolder"](input)
  }),
)
