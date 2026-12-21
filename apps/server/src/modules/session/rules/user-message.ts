import type { PendingMessage } from "@ivin/contracts/session"
import type { HarnessEvent, ImageData, MessageSender } from "@ivin/contracts/transcript"

export interface UserMessage {
  readonly id: string
  readonly text: string
  readonly images: readonly ImageData[]
  readonly sender?: MessageSender
  readonly chainDepth?: number
}

const sentByOf = ({ sender, chainDepth }: UserMessage | PendingMessage) => ({
  ...(sender === undefined ? {} : { sender }),
  ...(chainDepth === undefined ? {} : { chainDepth }),
})

export const unsent = (message: UserMessage | PendingMessage): PendingMessage => ({
  id: message.id,
  text: message.text,
  images: message.images.map(({ id, number, mediaType }) => ({ id, number, mediaType })),
  ...sentByOf(message),
})

export const userMessageEvent = (
  message: UserMessage | PendingMessage,
  steer = false,
): HarnessEvent => ({
  type: "user_message",
  text: message.text,
  images: unsent(message).images,
  // Left out of turn-starting messages, so they are stored as before steers existed.
  steer: steer || undefined,
  ...sentByOf(message),
  raw: null,
})

// The agent reads which session wrote to it, and how to answer; the transcript keeps the text alone.
export const agentTextOf = (message: UserMessage | PendingMessage) =>
  message.sender?._tag === "session"
    ? `[Message from the ivin session "${message.sender.title}" (id ${message.sender.sessionId}). Answer it, if at all, with the send_to_session tool.]\n\n${message.text}`
    : message.text
