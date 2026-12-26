import { useLayoutEffect, useRef, useState } from "react"
import { Icon, Markdown, MessageText, splitBlocks, Text } from "@ivin/plugin-api/ui"
import type { MessageSender, SlotProps } from "@ivin/plugin-api/ui"
import { SessionLink } from "./sender-line.tsx"

type MessageItem = Extract<SlotProps["transcript.message"]["item"], { type: "message" }>

// Folding hides these or runs them on as text, so a message holding one can unfold even when it fits.
const FLATTENED = "li, pre, table, blockquote, img, hr"

// An agent can pass on what it read in the user's message, such as a pasted text or an attached file.
const holdsBlocks = (text: string) =>
  /<attached-file bytes="\d+">[^\n]+?<\/attached-file>/.test(text) ||
  splitBlocks(text).some(({ type }) => type !== "text")

const TIME_FORMAT = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" })

// By item, so a session switch does not fold a message back.
const unfolded = new Set<string>()

export function SessionMessage({
  item,
  sender,
  sessionId,
}: {
  item: MessageItem
  sender: Extract<MessageSender, { _tag: "session" }>
  sessionId: string
}) {
  const text = useRef<HTMLDivElement>(null)
  const hasBlocks = holdsBlocks(item.text)
  const [open, setShownOpen] = useState(() => unfolded.has(item.id))
  const [isCut, setIsCut] = useState(false)
  const setOpen = (next: boolean) => {
    if (next) unfolded.add(item.id)
    else unfolded.delete(item.id)
    setShownOpen(next)
  }
  useLayoutEffect(() => {
    // The host draws a link's failure after the Markdown, outside what is cut.
    const element = text.current?.firstElementChild
    if (!element || open) return
    const measure = () =>
      setIsCut(
        hasBlocks ||
          element.scrollHeight > element.clientHeight + 1 ||
          element.querySelector(FLATTENED) !== null,
      )
    measure()
    const resizes = new ResizeObserver(measure)
    resizes.observe(element)
    return () => resizes.disconnect()
  }, [item.text, hasBlocks, open])
  return (
    <div className="session-message" data-message-frame="">
      <div className="session-message__head" data-testid="message-sender" data-text-skip="">
        <Icon name="robot" size={14} label="From session" />
        <Text size="sm" tone="muted" truncate>
          <SessionLink sessionId={sender.sessionId} title={sender.title} />
        </Text>
        <time dateTime={new Date(item.at).toISOString()}>{TIME_FORMAT.format(item.at)}</time>
      </div>
      <div
        ref={text}
        className="session-message__text"
        data-folded={!open || undefined}
        data-text-clip={open ? undefined : ""}
        // The Tab key can reach a link in the lines that are cut.
        onFocus={(event) => {
          if (isCut && event.target.matches(":focus-visible")) setOpen(true)
        }}
      >
        {hasBlocks ? (
          <div className="session-message__plain">
            <MessageText
              sessionId={sessionId}
              itemId={item.id}
              text={item.text}
              images={item.images}
            />
          </div>
        ) : (
          <Markdown text={item.text} sessionId={sessionId} />
        )}
      </div>
      {(isCut || open) && (
        <button
          type="button"
          className="session-message__toggle"
          aria-expanded={open}
          data-text-unfold={open ? undefined : ""}
          data-text-skip=""
          onClick={() => setOpen(!open)}
        >
          {open ? "Show less" : "Show more"}
        </button>
      )}
    </div>
  )
}
