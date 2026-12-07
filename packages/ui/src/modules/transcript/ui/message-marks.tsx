import { PreviewCard } from "@base-ui/react/preview-card"
import type { UserMessageEntry } from "@ivin/contracts/transcript"
import { memo, useCallback, useId, useLayoutEffect, useMemo, useRef, useState } from "react"
import { ErrorMessage } from "../../../core/components/error-message/error-message.tsx"
import { KeyHints } from "../../../core/components/key-hints/key-hints.tsx"
import { markCount, markOf, messageAt, plainText } from "../rules/message-marks.ts"
import "./message-marks.css"

// Keep in step with message-marks.css: the column's share of the transcript's height, and a mark's room.
const COLUMN_SHARE = 0.7
const MAX_PITCH = 12

// Several messages share a mark once their marks no longer fit the column.
export function MessageMarks({
  messages,
  litId,
  loadingId,
  failed,
  onJump,
  onRetry,
}: {
  messages: ReadonlyArray<UserMessageEntry>
  litId: string | undefined
  loadingId: string | undefined
  failed: boolean
  onJump: (message: UserMessageEntry) => void
  onRetry: () => void
}) {
  const id = useId()
  const column = useRef<HTMLDivElement | null>(null)
  const [room, setRoom] = useState(0)
  const [hovered, setHovered] = useState<number | null>(null)
  const [keyed, setKeyed] = useState<number | null>(null)
  const resizes = useRef<ResizeObserver | null>(null)
  const measure = useCallback((slot: HTMLDivElement | null) => {
    resizes.current?.disconnect()
    if (!slot) return
    resizes.current = new ResizeObserver(() => setRoom(slot.clientHeight * COLUMN_SHARE))
    resizes.current.observe(slot)
  }, [])

  const labels = useMemo(() => messages.map((message) => plainText(message.text)), [messages])
  const count = messages.length
  const marks = markCount(count, Math.min(count * MAX_PITCH, room))
  const lit = messages.findIndex((message) => message.id === litId)
  const loading = messages.findIndex((message) => message.id === loadingId)
  const active = hovered ?? keyed
  const activeMark = active === null ? null : markOf(active, count, marks)
  // The card keeps the last message and mark while it fades out.
  const [shown, setShown] = useState<number | null>(null)
  if (active !== null && active !== shown) setShown(active)
  const shownMessage = shown === null ? undefined : messages[shown]
  const shownMark = shown === null ? null : markOf(shown, count, marks)
  const [anchor, setAnchor] = useState<Element | null>(null)
  useLayoutEffect(() => {
    setAnchor(shownMark === null ? null : (column.current?.children[shownMark] ?? null))
  }, [shownMark, marks])

  const messageUnder = (clientY: number) => {
    const box = column.current!.getBoundingClientRect()
    return messageAt((clientY - box.top) / box.height, count)
  }

  return (
    <div ref={measure} className="iv-message-marks" data-testid="message-marks">
      <div
        ref={column}
        className="iv-message-marks__column"
        role="listbox"
        tabIndex={0}
        aria-label="Jump to a message"
        aria-activedescendant={keyed === null ? undefined : `${id}-${markOf(keyed, count, marks)}`}
        onPointerMove={(event) => setHovered(messageUnder(event.clientY))}
        onPointerLeave={() => setHovered(null)}
        onClick={(event) => onJump(messages[messageUnder(event.clientY)]!)}
        onBlur={() => setKeyed(null)}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault()
            const from = keyed ?? (lit === -1 ? count - 1 : lit)
            setKeyed(Math.max(0, Math.min(count - 1, from + (event.key === "ArrowDown" ? 1 : -1))))
          } else if (event.key === "Enter" && keyed !== null) {
            event.preventDefault()
            onJump(messages[keyed]!)
          } else if (event.key === "Escape" && keyed !== null) {
            // Closing the card must not also stop the agent.
            event.preventDefault()
            setKeyed(null)
          }
        }}
      >
        {Array.from({ length: marks }, (_, at) => {
          const first = Math.ceil((at * count) / marks)
          const distance = activeMark === null ? null : Math.abs(at - activeMark)
          return (
            <Mark
              key={at}
              id={`${id}-${at}`}
              label={labels[first]!}
              lit={lit !== -1 && markOf(lit, count, marks) === at}
              near={distance !== null && distance <= 2 ? distance : undefined}
              loading={loading !== -1 && markOf(loading, count, marks) === at}
            />
          )
        })}
      </div>
      {anchor !== null && shownMessage !== undefined && (
        <MarkCard
          open={activeMark !== null && !failed}
          anchor={anchor}
          message={shownMessage}
          below={shownMark! < marks / 2}
          byKeyboard={hovered === null}
        />
      )}
      {failed && (
        <div className="iv-message-marks__failure">
          <ErrorMessage message="The message could not be loaded." onRetry={onRetry} />
        </div>
      )}
    </div>
  )
}

const Mark = memo(function Mark({
  id,
  label,
  lit,
  near,
  loading,
}: {
  id: string
  label: string
  lit: boolean
  near: number | undefined
  loading: boolean
}) {
  return (
    <div
      id={id}
      className="iv-message-marks__cell"
      role="option"
      aria-label={label}
      aria-selected={lit}
      data-lit={lit || undefined}
      data-near={near}
      data-loading={loading || undefined}
    >
      <span className="iv-message-marks__mark" />
    </div>
  )
})

// One card for the column, which moves to the hovered mark instead of reappearing there.
function MarkCard({
  open,
  anchor,
  message,
  below,
  byKeyboard,
}: {
  open: boolean
  anchor: Element
  message: UserMessageEntry
  below: boolean
  byKeyboard: boolean
}) {
  return (
    <PreviewCard.Root open={open}>
      <PreviewCard.Portal>
        <PreviewCard.Positioner
          className="iv-message-marks__positioner"
          data-keyboard={byKeyboard || undefined}
          anchor={anchor}
          side="left"
          sideOffset={4}
          // Toward the column's middle, so the card never leaves the transcript.
          align={below ? "start" : "end"}
          alignOffset={-20}
          collisionPadding={8}
        >
          <PreviewCard.Popup
            className="iv-message-marks__card"
            data-testid="message-card"
            aria-hidden="true"
          >
            <p className="iv-message-marks__bubble">{plainText(message.text)}</p>
            {message.lastAgentMessage === null ? (
              <p className="iv-message-marks__none">No answer yet</p>
            ) : (
              <p className="iv-message-marks__answer">{plainText(message.lastAgentMessage)}</p>
            )}
            {byKeyboard && (
              <KeyHints
                hints={[
                  { key: "↵", label: "Jump" },
                  { key: "Esc", label: "Close" },
                ]}
              />
            )}
          </PreviewCard.Popup>
        </PreviewCard.Positioner>
      </PreviewCard.Portal>
    </PreviewCard.Root>
  )
}
