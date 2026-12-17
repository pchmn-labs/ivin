import { Effect } from "effect"
import { Atom } from "effect/reactivity"
import { ServerClient, serverRuntime } from "../../../core/server-client.ts"

// One atom per tool call, so reading two calls at once gives each its own result.
export const readToolCallOf = Atom.family((_key: string) =>
  serverRuntime.fn<{ readonly sessionId: string; readonly itemId: string }>()(
    Effect.fnUntraced(function* ({ sessionId, itemId }) {
      const client = yield* ServerClient
      return yield* client["transcript.getToolCall"]({ sessionId, itemId })
    }),
  ),
)
