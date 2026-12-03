import { Effect } from "effect"
import { Atom } from "effect/reactivity"
import { ServerClient, serverRuntime } from "../../../core/server-client.ts"

export const listOutsideFolderOf = Atom.family((_folder: string) =>
  serverRuntime.fn<{ readonly sessionId: string; readonly path: string }>()(
    Effect.fnUntraced(function* ({ sessionId, path }) {
      const client = yield* ServerClient
      return yield* client["file.listOutsideFolder"]({ sessionId, path })
    }),
  ),
)
