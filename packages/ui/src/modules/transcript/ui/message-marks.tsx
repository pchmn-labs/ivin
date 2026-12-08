import type { UserMessageEntry } from "@ivin/contracts/transcript"
import {
  Suspense,
  lazy,
  memo,
  useCallback,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react"
import { ErrorMessage } from "../../../core/components/error-message/error-message.tsx"
import { markCount, markOf, messageAt, plainText } from "../rules/message-marks.ts"
import "./message-marks.css"

const MessageCard = lazy(() => import("./message-card-popup.tsx"))

// Keep in step with message-marks.css: the column's share of the transcript's height, and a mark's room.
const COLUMN_SHARE = 0.7
const MAX_PITCH = 12

// Several messages share a mark once their marks no longer fit the column.
export function MessageMarks({
  sessionId,
  messages,
  marked,
  litId,
  loadingId,
  failed,
  onJump,
  onRetry,
}: {
  sessionId: string
  messages: ReadonlyArray<UserMessageEntry>
  // The turns whose mark takes the marked colour, by their user message's id.
  marked: ReadonlySet<string>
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
  // The card keeps the last message, mark and input while it fades out.
  const byKeyboard = hovered === null
  const [shown, setShown] = useState<{ index: number; byKeyboard: boolean } | null>(null)
  if (active !== null && (shown?.index !== active || shown.byKeyboard !== byKeyboard)) {
    setShown({ index: active, byKeyboard })
  }
  const shownMessage = shown === null ? undefined : messages[shown.index]
  const shownMark = shown === null ? null : markOf(shown.index, count, marks)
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
          const next = Math.ceil(((at + 1) * count) / marks)
          const distance = activeMark === null ? null : Math.abs(at - activeMark)
          return (
            <Mark
              key={at}
              id={`${id}-${at}`}
              label={labels[first]!}
              lit={lit !== -1 && markOf(lit, count, marks) === at}
              marked={messages.slice(first, next).some((message) => marked.has(message.id))}
              near={distance !== null && distance <= 2 ? distance : undefined}
              loading={loading !== -1 && markOf(loading, count, marks) === at}
            />
          )
        })}
      </div>
      {anchor !== null && shownMessage !== undefined && (
        <Suspense fallback={null}>
          <MessageCard
            open={activeMark !== null && !failed}
            anchor={anchor}
            sessionId={sessionId}
            message={shownMessage}
            end={messages[shown!.index + 1]?.position ?? null}
            below={shownMark! < marks / 2}
            byKeyboard={shown!.byKeyboard}
          />
        </Suspense>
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
  marked,
  near,
  loading,
}: {
  id: string
  label: string
  lit: boolean
  marked: boolean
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
      data-marked={marked || undefined}
      data-near={near}
      data-loading={loading || undefined}
    >
      <span className="iv-message-marks__mark" />
    </div>
  )
})
