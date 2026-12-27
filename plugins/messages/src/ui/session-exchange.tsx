import { Button, ErrorMessage, Icon, useOpenView, useSessions } from "@ivin/plugin-api/ui"
import type { ActionFailure, SlotProps } from "@ivin/plugin-api/ui"
import { useState } from "react"
import { messageCount } from "../rules/message-count.ts"
import { focusConversation } from "./conversation-focus.ts"

type Props = SlotProps["transcript.sessionExchange"]

const TIME_FORMAT = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" })

const headOf = (messages: Props["messages"]) => {
  const directions = new Set(messages.map(({ direction }) => direction))
  if (directions.size === 2) return "Conversation with"
  return directions.has("sent") ? "Message to" : "Message from"
}

export function SessionExchange({
  sessionId,
  peer,
  messages,
  continues,
  litId,
  open,
  onOpenChange,
}: Props) {
  const openView = useOpenView()
  const live = useSessions().find((session) => session.id === peer.sessionId)
  const [failure, setFailure] = useState<ActionFailure & { messageId: string | null }>()
  const start = messages[0]
  const last = messages.at(-1)
  if (start === undefined || last === undefined) return null
  const title = live?.title || peer.title || "another session"
  const show = async (messageId: string | null) => {
    setFailure(undefined)
    focusConversation(
      sessionId,
      { id: peer.sessionId, title },
      { startId: start.id, size: messages.length, messageId },
    )
    const failed = await openView(sessionId, "messages/session-conversation", {
      peerId: peer.sessionId,
    })
    setFailure(failed && { ...failed, messageId })
  }
  return (
    <>
      <div className="session-exchange">
        <div className="session-exchange__head" data-open={open || undefined}>
          <button
            type="button"
            className="session-exchange__toggle"
            aria-expanded={open}
            onClick={() => onOpenChange(!open)}
          >
            <Icon name="chats" size={14} />
            <span>{headOf(messages)}</span>
            <span className="session-exchange__peer">{title}</span>
          </button>
          <span className="session-exchange__meta">
            {messageCount(messages.length, continues)} · {TIME_FORMAT.format(last.at)}
          </span>
          <span className="session-exchange__details">
            <Button size="sm" variant="ghost" onClick={() => void show(null)}>
              Details
            </Button>
          </span>
          <span className="session-exchange__chevron">
            <Icon name={open ? "chevron-down" : "chevron-right"} size={12} />
          </span>
        </div>
        {open && (
          <ol className="session-exchange__messages">
            {messages.map((message, index) => {
              // The side alone tells who speaks, once each side has been named.
              const isNamed =
                messages.findIndex(({ direction }) => direction === message.direction) === index
              return (
                <li key={message.id} data-direction={message.direction}>
                  {isNamed && (
                    <span className="session-exchange__name">
                      {message.direction === "sent" ? "This session" : title}
                    </span>
                  )}
                  <button
                    type="button"
                    className="session-exchange__line"
                    data-exchange-item={message.id}
                    data-lit={message.id === litId || undefined}
                    onClick={() => void show(message.id)}
                  >
                    {message.line}
                  </button>
                </li>
              )
            })}
          </ol>
        )}
      </div>
      {failure !== undefined && (
        <ErrorMessage
          message={failure.text}
          {...(failure.retryable && { onRetry: () => void show(failure.messageId) })}
        />
      )}
    </>
  )
}
