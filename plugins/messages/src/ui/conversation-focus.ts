import { useSyncExternalStore } from "react"

// What a click in the transcript asks of the conversation's view, which stays one tab per session.
export interface ConversationFocus {
  // The first message of the exchange, and how many it holds.
  readonly startId: string
  readonly size: number
  readonly messageId: string | null
}

const focuses = new Map<string, ConversationFocus>()
const titles = new Map<string, string>()
const listeners = new Set<() => void>()
const keyOf = (sessionId: string, peerId: string) => `${sessionId} ${peerId}`

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

export const focusConversation = (
  sessionId: string,
  peer: { readonly id: string; readonly title: string },
  focus: ConversationFocus,
) => {
  titles.set(peer.id, peer.title)
  focuses.set(keyOf(sessionId, peer.id), focus)
  for (const listener of listeners) listener()
}

export const useConversationFocus = (sessionId: string, peerId: string) =>
  useSyncExternalStore(subscribe, () => focuses.get(keyOf(sessionId, peerId)))

export const peerTitleOf = (peerId: string) => titles.get(peerId) ?? "Conversation"
