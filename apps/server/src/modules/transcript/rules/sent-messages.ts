import type { SentMessage, TranscriptEvent } from "@ivin/contracts/transcript"

type UserMessageEvent = Extract<TranscriptEvent, { type: "user_message" }>

const sameText = (a: SentMessage, b: SentMessage) =>
  a.text === b.text && a.images.length === 0 && b.images.length === 0

// `events`: newest first. A text sent again right after itself is kept once.
export const sentMessages = (
  events: ReadonlyArray<UserMessageEvent>,
): ReadonlyArray<SentMessage> => {
  const messages: SentMessage[] = []
  for (const event of events) {
    const message = {
      id: event.id,
      sessionId: event.sessionId,
      text: event.text,
      images: event.images ?? [],
    }
    const last = messages.at(-1)
    if (last === undefined || !sameText(last, message)) messages.push(message)
  }
  return messages
}
