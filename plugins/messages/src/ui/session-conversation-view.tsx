import {
  ErrorMessage,
  Markdown,
  MessageText,
  Text,
  splitBlocks,
  useJumpToItem,
  useSessionConversation,
  useSessions,
} from "@ivin/plugin-api/ui"
import type { ActionFailure, SessionMessage, ViewProps } from "@ivin/plugin-api/ui"
import { Fragment, useLayoutEffect, useRef, useState } from "react"
import { messageCount } from "../rules/message-count.ts"
import { peerTitleOf, useConversationFocus } from "./conversation-focus.ts"
import { SessionLink } from "./sender-line.tsx"

const TIME_FORMAT = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" })

// An agent can pass on what it read in the user's message, such as a pasted text or an attached file.
const holdsBlocks = (text: string) =>
  /<attached-file bytes="\d+">[^\n]+?<\/attached-file>/.test(text) ||
  splitBlocks(text).some(({ type }) => type !== "text")

// The host's: a view can be shown beside, in a sheet or in a dialog.
const scrollerOf = (element: Element | null) => {
  let parent = element?.parentElement
  while (parent && !/auto|scroll/.test(getComputedStyle(parent).overflowY))
    parent = parent.parentElement
  return parent
}

function Body({ message, sessionId }: { message: SessionMessage; sessionId: string }) {
  return holdsBlocks(message.text) ? (
    <MessageText sessionId={sessionId} itemId={message.id} text={message.text} images={[]} />
  ) : (
    <Markdown text={message.text} sessionId={sessionId} />
  )
}

export function SessionConversationView({ sessionId, params }: ViewProps) {
  const peerId = typeof params["peerId"] === "string" ? params["peerId"] : ""
  const { messages, failure, retry } = useSessionConversation(sessionId, peerId)
  const focus = useConversationFocus(sessionId, peerId)
  const isDeleted = !useSessions().some(({ id }) => id === peerId)
  const jump = useJumpToItem()
  const [jumpFailure, setJumpFailure] = useState<ActionFailure>()
  const list = useRef<HTMLOListElement>(null)
  const placed = useRef<{ focus: typeof focus; awaitsTarget: boolean }>(null)
  useLayoutEffect(() => {
    if (messages === undefined) return
    const element = (id: string) =>
      list.current?.querySelector(`[data-message="${CSS.escape(id)}"]`)
    const target = focus?.messageId ? element(focus.messageId) : null
    const start = focus && element(focus.startId)
    const view = scrollerOf(list.current)
    if (!view) return
    // A message clicked as it arrives is listed a moment later; other changes leave the reader where they are.
    const isPlaced = placed.current !== null && placed.current.focus === focus
    if (isPlaced && !(placed.current?.awaitsTarget && target)) return
    placed.current = { focus, awaitsTarget: Boolean(focus?.messageId) && !target }
    // scrollIntoView would also scroll the window, which hides its header.
    const offset = (item: Element) =>
      item.getBoundingClientRect().top - view.getBoundingClientRect().top + view.scrollTop
    if (target) view.scrollTop = offset(target) - (view.clientHeight - target.clientHeight) / 2
    else if (start) view.scrollTop = offset(start.previousElementSibling ?? start)
    else view.scrollTop = view.scrollHeight
  }, [focus, messages])

  if (failure !== null && messages === undefined)
    return (
      <div className="session-conversation__note">
        <ErrorMessage message={failure.text} onRetry={retry} />
      </div>
    )
  if (messages === undefined) return null
  if (messages.length === 0)
    return (
      <div className="session-conversation__note">
        <Text size="sm" tone="muted">
          These messages are no longer in the session.
        </Text>
      </div>
    )
  const showInTranscript = async (id: string) => {
    setJumpFailure(undefined)
    setJumpFailure(await jump(sessionId, id, { light: "message" }))
  }
  return (
    <>
      {failure !== null && (
        <div className="session-conversation__note">
          <ErrorMessage message={failure.text} onRetry={retry} />
        </div>
      )}
      {jumpFailure !== undefined && (
        <div className="session-conversation__note">
          <ErrorMessage message={jumpFailure.text} />
        </div>
      )}
      <ol ref={list} className="session-conversation">
        {messages.map((message, index) => {
          const isStart = message.id === focus?.startId && index > 0
          const follows = !isStart && messages[index - 1]?.direction === message.direction
          return (
            <Fragment key={message.id}>
              {isStart && (
                <li className="session-conversation__new">{messageCount(focus.size, true)}</li>
              )}
              <li
                data-message={message.id}
                data-direction={message.direction}
                data-follows={follows || undefined}
                data-target={message.id === focus?.messageId || undefined}
              >
                <div className="session-conversation__head">
                  {!follows && (
                    <span className="session-conversation__peer">
                      {message.direction === "sent" ? (
                        "This session"
                      ) : isDeleted ? (
                        peerTitleOf(peerId)
                      ) : (
                        <SessionLink sessionId={peerId} title={peerTitleOf(peerId)} />
                      )}
                    </span>
                  )}
                  <button
                    type="button"
                    className="session-conversation__time"
                    title="Show in the transcript"
                    onClick={() => void showInTranscript(message.id)}
                  >
                    {TIME_FORMAT.format(message.at)}
                  </button>
                </div>
                <div className="session-conversation__text">
                  <Body message={message} sessionId={sessionId} />
                </div>
              </li>
            </Fragment>
          )
        })}
      </ol>
    </>
  )
}
