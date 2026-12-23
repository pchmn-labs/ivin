import type { PendingMessage } from "@ivin/contracts/session"
import type { HarnessEvent, ImageData, MessageSender } from "@ivin/contracts/transcript"

export interface UserMessage {
  readonly id: string
  readonly text: string
  readonly images: readonly ImageData[]
  readonly sender?: MessageSender
  readonly chainDepth?: number
  // The message a parent session created its child with.
  readonly opensChild?: boolean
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
export const agentTextOf = (message: UserMessage | PendingMessage) => {
  if (message.sender?._tag !== "session") return message.text
  const from = `the ivin session "${message.sender.title}" (id ${message.sender.sessionId})`
  // The plan mode is named because an agent in it may not call a tool it takes for a change.
  return "opensChild" in message && message.opensChild === true
    ? `[You are a child session of ${from}, which sent this message. When your work is done, or when you are blocked, tell it with the send_to_session tool, with what it needs to know: nothing else comes back to it. Do so in a read-only or plan mode too, since the message changes no file.]\n\n${message.text}`
    : `[Message from ${from}. Answer it, if at all, with the send_to_session tool.]\n\n${message.text}`
}
