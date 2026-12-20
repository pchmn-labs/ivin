import { TranscriptRpcs } from "@ivin/contracts/transcript"
import { Effect } from "effect"
import { Atom } from "effect/reactivity"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"

// One atom per tool call, so reading two calls at once gives each its own result.
export const readToolCallOf = Atom.family((_key: string) =>
  serverRuntime.fn<{ readonly sessionId: string; readonly itemId: string }>()(
    Effect.fnUntraced(function* ({ sessionId, itemId }) {
      const client = yield* rpcClient(TranscriptRpcs)
      return yield* client["transcript.getToolCall"]({ sessionId, itemId })
    }),
  ),
)
