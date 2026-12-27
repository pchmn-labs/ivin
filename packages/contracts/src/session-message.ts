import { ivinToolOf } from "./ivin-tool.ts"
import type { SessionMessage, TranscriptItem } from "./transcript.ts"

// The message an item exchanged with another session, or null. The first message of a child session is its task, not part of a conversation.
export const sessionMessageOf = (item: TranscriptItem): SessionMessage | null => {
  const fields = { id: item.id, position: item.position, at: item.at }
  if (item.type === "message") {
    if (item.role !== "user" || item.sender?._tag !== "session" || item.opensChild) return null
    const { sessionId, title } = item.sender
    return {
      ...fields,
      peerId: sessionId,
      peerTitle: title,
      direction: "received",
      text: item.text,
    }
  }
  if (item.type !== "tool_call" || item.parentToolCallId !== undefined) return null
  const called = item.status === "done" ? ivinToolOf(item) : null
  if (called?.tool !== "send_to_session") return null
  const { sessionId, text } = called.input
  if (typeof sessionId !== "string" || typeof text !== "string") return null
  return {
    ...fields,
    peerId: sessionId.trim(),
    peerTitle: null,
    direction: "sent",
    text,
  }
}
