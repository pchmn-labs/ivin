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
  // On the message the user starts a child session with, unless they asked not to tell the parent.
  readonly parentToTell?: { readonly sessionId: string; readonly title: string }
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
  opensChild: ("opensChild" in message && message.opensChild) || undefined,
  ...sentByOf(message),
  raw: null,
})

const named = (sessionId: string, title: string) => `the ivin session "${title}" (id ${sessionId})`

// The plan mode is named because an agent in it may not call a tool it takes for a change.
const TELL_PARENT =
  "When your work is done, or when you are blocked, tell it with the send_to_session tool, with what it needs to know: nothing else comes back to it. Do so in a read-only or plan mode too, since the message changes no file."

// The message starts a turn whose answer pushes the agent's last one, and its questions, out of the user's sight.
const ASK_AGAIN =
  "If the user has not answered a question you asked them, ask it again: with your tool for asking the user when you have one, else at the end of your answer."

// The agent reads which session wrote to it, and how to answer; the transcript keeps the text alone.
export const agentTextOf = (message: UserMessage | PendingMessage) => {
  const { text, sender } = message
  if ("parentToTell" in message && message.parentToTell !== undefined) {
    const parent = named(message.parentToTell.sessionId, message.parentToTell.title)
    // After the text, and on the line of a /command, whose name must open the message and end at a space.
    const gap = text.trimStart().startsWith("/") ? " " : "\n\n"
    return `${text}${gap}[You are a child session of ${parent}. The user sent this message, not that session. ${TELL_PARENT}]`
  }
  if (sender?._tag !== "session") return text
  const from = named(sender.sessionId, sender.title)
  return "opensChild" in message && message.opensChild === true
    ? `[You are a child session of ${from}, which sent this message. ${TELL_PARENT}]\n\n${text}`
    : `[Message from ${from}. Answer it, if at all, with the send_to_session tool. ${ASK_AGAIN}]\n\n${text}`
}
