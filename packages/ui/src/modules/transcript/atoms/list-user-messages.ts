import { TranscriptRpcs, type UserMessageEntry } from "@ivin/contracts/transcript"
import { Effect } from "effect"
import { Atom, AsyncResult } from "effect/reactivity"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"
import { messageMarks, stableMarks } from "../rules/message-marks.ts"
import { transcriptOf } from "./get-items.ts"

// Not kept alive: each opening of the transcript lists the messages again.
export const userMessagesOf = Atom.family((sessionId: string) =>
  serverRuntime.atom(
    Effect.gen(function* () {
      const client = yield* rpcClient(TranscriptRpcs)
      return yield* client["transcript.listUserMessages"]({ sessionId })
    }),
  ),
)

// Empty until the server's list comes, so the column never shows only the loaded messages.
export const messageMarksOf = Atom.family((sessionId: string) => {
  let shown: ReadonlyArray<UserMessageEntry> = []
  return Atom.readable((get) => {
    const listed = get(userMessagesOf(sessionId))
    if (!AsyncResult.isSuccess(listed)) return shown
    shown = stableMarks(shown, messageMarks(listed.value, get(transcriptOf(sessionId).list.items)))
    return shown
  })
})
