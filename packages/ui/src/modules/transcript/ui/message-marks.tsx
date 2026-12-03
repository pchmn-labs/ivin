import type { UserMessageEntry } from "@ivin/contracts/transcript"
import { memo, useCallback, useId, useMemo, useRef, useState } from "react"
import { ErrorMessage } from "../../../core/components/error-message/error-message.tsx"
import { KeyHints } from "../../../core/components/key-hints/key-hints.tsx"
import { markCount, markOf, messageAt, plainText } from "../rules/message-marks.ts"
import "./message-marks.css"

// Keep in step with message-marks.css: the column's share of the transcript's height, and a mark's room.
const COLUMN_SHARE = 0.7
const MAX_PITCH = 12

export function MessageMarks({
  marks,
  litId,
  loadingId,
  failed,
  onJump,
  onRetry,
}: {
  marks: ReadonlyArray<UserMessageEntry>
  litId: string | undefined
  loadingId: string | undefined
  failed: boolean
  onJump: (mark: UserMessageEntry) => void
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

  const labels = useMemo(() => marks.map((mark) => plainText(mark.text)), [marks])
  const count = marks.length
  const drawn = markCount(count, Math.min(count * MAX_PITCH, room))
  const lit = marks.findIndex((mark) => mark.id === litId)
  const loading = marks.findIndex((mark) => mark.id === loadingId)
  const active = hovered ?? keyed
  const activeMark = active === null ? null : markOf(active, count, drawn)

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
        aria-activedescendant={keyed === null ? undefined : `${id}-${markOf(keyed, count, drawn)}`}
        onPointerMove={(event) => setHovered(messageUnder(event.clientY))}
        onPointerLeave={() => setHovered(null)}
        onClick={(event) => onJump(marks[messageUnder(event.clientY)]!)}
        onBlur={() => setKeyed(null)}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault()
            const from = keyed ?? (lit === -1 ? count - 1 : lit)
            setKeyed(Math.max(0, Math.min(count - 1, from + (event.key === "ArrowDown" ? 1 : -1))))
          } else if (event.key === "Enter" && keyed !== null) {
            event.preventDefault()
            onJump(marks[keyed]!)
          } else if (event.key === "Escape" && keyed !== null) {
            // Closing the card must not also stop the agent.
            event.preventDefault()
            setKeyed(null)
          }
        }}
      >
        {Array.from({ length: drawn }, (_, at) => {
          const first = Math.ceil((at * count) / drawn)
          const distance = activeMark === null ? null : Math.abs(at - activeMark)
          return (
            <Mark
              key={at}
              id={`${id}-${at}`}
              label={labels[first]!}
              lit={lit !== -1 && markOf(lit, count, drawn) === at}
              near={distance !== null && distance <= 2 ? distance : undefined}
              loading={loading !== -1 && markOf(loading, count, drawn) === at}
              card={
                at === activeMark && !failed ? (
                  <MarkCard
                    mark={marks[active!]!}
                    below={at < drawn / 2}
                    byKeyboard={hovered === null}
                  />
                ) : null
              }
            />
          )
        })}
      </div>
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
  card,
}: {
  id: string
  label: string
  lit: boolean
  near: number | undefined
  loading: boolean
  card: React.ReactNode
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
      {card}
    </div>
  )
})

function MarkCard({
  mark,
  below,
  byKeyboard,
}: {
  mark: UserMessageEntry
  below: boolean
  byKeyboard: boolean
}) {
  return (
    <div
      className="iv-message-marks__card"
      data-side={below ? "below" : "above"}
      data-testid="message-card"
      aria-hidden="true"
    >
      <p className="iv-message-marks__bubble">{plainText(mark.text)}</p>
      {mark.answer === null ? (
        <p className="iv-message-marks__none">No answer yet</p>
      ) : (
        <p className="iv-message-marks__answer">{plainText(mark.answer)}</p>
      )}
      {byKeyboard && (
        <KeyHints
          hints={[
            { key: "↵", label: "Jump" },
            { key: "Esc", label: "Close" },
          ]}
        />
      )}
    </div>
  )
}
