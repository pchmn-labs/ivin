import type { SentMessage, TranscriptEvent } from "@ivin/contracts/transcript"

type UserMessage = Pick<
  Extract<TranscriptEvent, { type: "user_message" }>,
  "id" | "sessionId" | "text" | "images"
>

// `events`: newest first.
export const sentMessages = (events: ReadonlyArray<UserMessage>): ReadonlyArray<SentMessage> => {
  const messages: SentMessage[] = []
  for (const event of events) {
    const message = {
      id: event.id,
      sessionId: event.sessionId,
      text: event.text,
      images: event.images ?? [],
    }
    const last = messages.at(-1)
    if (last?.text !== message.text) messages.push(message)
  }
  return messages
}
