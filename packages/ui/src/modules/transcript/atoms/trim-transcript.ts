import { Effect } from "effect"
import { serverRuntime } from "../../../core/server-client.ts"
import { transcriptOf } from "./get-items.ts"

export const trimTranscriptAtom = serverRuntime.fn<string>()(
  Effect.fnUntraced(function* (sessionId) {
    yield* transcriptOf(sessionId).leave
  }),
)
