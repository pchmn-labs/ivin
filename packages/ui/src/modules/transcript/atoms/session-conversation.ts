import { sessionMessageOf } from "@ivin/contracts/session-message"
import { TranscriptRpcs } from "@ivin/contracts/transcript"
import { Effect } from "effect"
import { Atom } from "effect/reactivity"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"
import { transcriptOf } from "./get-items.ts"

const separator = "\n"

// `asOf`, a message, is in the key: another one lists the conversation again.
const listed = Atom.family((key: string) => {
  const [sessionId = "", peerId = ""] = key.split(separator)
  return serverRuntime.atom(
    Effect.gen(function* () {
      const client = yield* rpcClient(TranscriptRpcs)
      return yield* client["transcript.listSessionMessages"]({ sessionId, peerId })
    }),
  )
})

const lastIdOf = Atom.family((key: string) => {
  const [sessionId = "", peerId = ""] = key.split(separator)
  return Atom.readable(
    (get) =>
      get(transcriptOf(sessionId).list.items).findLast(
        (item) => sessionMessageOf(item)?.peerId === peerId,
      )?.id ?? "",
  )
})

export const sessionConversationOf = (sessionId: string, peerId: string) => {
  const key = [sessionId, peerId].join(separator)
  return {
    lastId: lastIdOf(key),
    listed: (asOf: string) => listed([key, asOf].join(separator)),
  }
}
