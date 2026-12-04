import { Effect } from "effect"
import { Atom } from "effect/reactivity"
import { ServerClient, serverRuntime } from "../../../core/server-client.ts"

export const listFilesOf = Atom.family((_key: string) =>
  serverRuntime.fn<{ readonly sessionId: string; readonly folder?: string }>()(
    Effect.fnUntraced(function* ({ sessionId, folder }) {
      const client = yield* ServerClient
      return yield* client["file.listFiles"]({
        sessionId,
        ...(folder !== undefined && { folder }),
      })
    }),
  ),
)

export const listFilesKey = (sessionId: string, folder = "") => `${sessionId}\n${folder}`
