import { sessionMessageOf } from "@ivin/contracts/session-message"
import type { TranscriptItem } from "@ivin/contracts/transcript"

// The messages exchanged with one other session, with nothing between them the user must read.
export interface SessionExchange {
  readonly id: string
  readonly peerId: string
  readonly itemIds: ReadonlyArray<string>
  // The last of the peer's messages that opened a turn.
  readonly openingId?: string
  // An earlier exchange with the same session is loaded.
  readonly continues?: true
}

// Another session's messages come in the order their last turn opened; `met`: the sessions of earlier exchanges.
export const exchangesOf = (
  items: ReadonlyArray<TranscriptItem>,
  met: ReadonlySet<string>,
): ReadonlyArray<SessionExchange> => {
  const byPeer = new Map<string, { ids: string[]; openingId?: string; openedAt: number }>()
  for (const item of items) {
    const message = sessionMessageOf(item)
    if (message === null) continue
    const exchange = byPeer.get(message.peerId) ?? { ids: [], openedAt: -1 }
    byPeer.set(message.peerId, exchange)
    exchange.ids.push(item.id)
    if (item.type === "message" && !item.steer) {
      exchange.openingId = item.id
      exchange.openedAt = item.position
    }
  }
  return [...byPeer]
    .toSorted(([, a], [, b]) => a.openedAt - b.openedAt)
    .map(([peerId, { ids, openingId }]) => ({
      id: exchangeFoldKey(ids[0]!),
      peerId,
      itemIds: ids,
      ...(openingId !== undefined && { openingId }),
      ...(met.has(peerId) && { continues: true as const }),
    }))
}

export const exchangeFoldKey = (messageId: string) => `exchange:${messageId}`

const QUESTION = /[?？][\s"'”»)*_]*$/m

// What another session's next message must not push out of sight: a question to the user, an answer to what the user wrote meanwhile, or a turn cut short.
export const concernsTheUser = (turn: ReadonlyArray<TranscriptItem>) => {
  if (
    turn.some(
      (item) =>
        item.type === "question" ||
        item.type === "interruption" ||
        item.type === "error" ||
        (item.type === "message" &&
          item.role === "user" &&
          item.steer &&
          item.sender === undefined),
    )
  )
    return true
  const last = turn.findLast((item) => item.type === "message" && item.role === "assistant")
  return last?.type === "message" && QUESTION.test(last.text)
}
