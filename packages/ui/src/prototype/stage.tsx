import {
  Fragment,
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentType,
  type ReactNode,
  type RefObject,
} from "react"
import { TURNS, plain, type Message } from "./content.ts"
import { Glyph, PinsProvider, usePins, type Pin } from "./pins.tsx"

export interface Variant {
  readonly name: string
  readonly slug: string
  // Draws a pin's flag in the column's left gutter, beside the pinned text.
  readonly flags?: boolean
  // How the margin's column draws the mark of a turn with pins.
  readonly pinMark?: "tint" | "long" | "none"
  // `transcript.messageActions`: the row under a message takes room, or floats over the next one.
  readonly actions?: "inline" | "floating" | "floating-current"
  readonly SideButtons?: ComponentType
  readonly Overlay?: ComponentType
}

interface StageApi {
  readonly scroller: RefObject<HTMLDivElement | null>
  readonly column: RefObject<HTMLDivElement | null>
  readonly variant: Variant
  // Bumped on every scroll and resize, for what follows the transcript's layout.
  readonly tick: number
  readonly holdSide: (held: boolean) => void
}

const StageContext = createContext<StageApi | null>(null)
export const useStage = () => useContext(StageContext)!

function renderPara(para: string, base: number, pins: ReadonlyArray<Pin>) {
  let offset = base
  return para.split("`").map((text, k) => {
    const start = offset
    const end = offset + text.length
    offset = end
    const cuts = new Set([start, end])
    for (const pin of pins) {
      const { start: a, end: b } = pin.range!
      if (a > start && a < end) cuts.add(a)
      if (b > start && b < end) cuts.add(b)
    }
    const sorted = [...cuts].sort((a, b) => a - b)
    const pieces: ReactNode[] = []
    for (let i = 0; i < sorted.length - 1; i++) {
      const a = sorted[i]!
      const b = sorted[i + 1]!
      const slice = text.slice(a - start, b - start)
      const pin = pins.find((p) => p.range!.start <= a && p.range!.end >= b)
      pieces.push(
        pin ? (
          <mark
            key={i}
            className="proto-hl"
            data-pin={pin.id}
          >
            {slice}
          </mark>
        ) : (
          <Fragment key={i}>{slice}</Fragment>
        ),
      )
    }
    return k % 2 === 1 ? <code key={k}>{pieces}</code> : <Fragment key={k}>{pieces}</Fragment>
  })
}

function Flag({ pin }: { pin: Pin }) {
  const { remove } = usePins()
  return (
    <button
      type="button"
      className="proto-flag"
      title="Unpin"
      aria-label="Unpin"
      contentEditable={false}
      onClick={() => remove(pin.id)}
    >
      <Glyph icon="pushPinFill" size={12} />
    </button>
  )
}

function MessageView({ message }: { message: Message }) {
  const { pins, toggleMessage, flash } = usePins()
  const { variant } = useStage()
  const own = pins.filter((pin) => pin.messageId === message.id)
  const parts = own.filter((pin) => pin.range)
  const whole = own.find((pin) => !pin.range)
  // A user bubble sits on the right, so its flag goes beside the message, not beside a paragraph.
  const messageFlag = message.role === "user" ? (whole ?? parts[0]) : whole
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), 1500)
    return () => clearTimeout(timer)
  }, [copied])

  let base = 0
  return (
    <article
      className="proto-message"
      data-role={message.role}
      data-msg={message.id}
      data-pinned={whole ? "" : undefined}
      data-flash={whole && flash === whole.id ? "" : undefined}
    >
      {variant.flags && messageFlag && (
        <span className="proto-flag-slot proto-flag-slot--message">
          <Flag pin={messageFlag} />
        </span>
      )}
      <div className="proto-message__body" data-msg-body={message.id}>
        {whole && (
          <button
            type="button"
            className="proto-flag proto-pinmark"
            title="Unpin"
            aria-label="Unpin"
            onClick={() => toggleMessage(message.id)}
          >
            <Glyph icon="pushPinFill" size={12} />
          </button>
        )}
        {message.paras.map((para, index) => {
          const start = base
          base += plain(para).length
          const flagged =
            variant.flags && message.role === "assistant"
              ? parts.find((pin) => pin.range!.start >= start && pin.range!.start < base)
            : undefined
          return (
            <p key={index} data-base={start}>
              {flagged && (
                <span className="proto-flag-slot">
                  <Flag pin={flagged} />
                </span>
              )}
              {renderPara(para, start, parts)}
            </p>
          )
        })}
      </div>
      <div className="proto-actions" role="toolbar" aria-label="Message actions">
        <button
          type="button"
          className="proto-ghost proto-actions__button"
          title={copied ? "Copied" : "Copy"}
          aria-label="Copy"
          onClick={() => setCopied(true)}
        >
          <Glyph icon={copied ? "check" : "copy"} />
        </button>
        <button
          type="button"
          className="proto-ghost proto-actions__button"
          title={whole ? "Unpin" : "Pin"}
          aria-label={whole ? "Unpin" : "Pin"}
          aria-pressed={Boolean(whole)}
          onClick={() => toggleMessage(message.id)}
        >
          <Glyph icon={whole ? "pushPinFill" : "pushPin"} />
        </button>
        <span className="proto-actions__time">{message.time}</span>
      </div>
    </article>
  )
}

interface Line {
  readonly top: number
  readonly left: number
  readonly width: number
}

const LINE_HEIGHT = 22

// One box per line of a pinned part, so text and code spans share one height.
function inBubble(column: HTMLElement, pinId: string) {
  return Boolean(column.querySelector(`[data-role="user"] mark[data-pin="${pinId}"]`))
}

function linesOf(column: HTMLElement, pinId: string): Line[] {
  const box = column.getBoundingClientRect()
  const lines: Array<{ center: number; left: number; right: number }> = []
  for (const mark of column.querySelectorAll(`mark[data-pin="${pinId}"]`)) {
    for (const rect of mark.getClientRects()) {
      if (rect.width === 0) continue
      const center = (rect.top + rect.bottom) / 2 - box.top
      const left = rect.left - box.left
      const right = rect.right - box.left
      const line = lines.find((l) => Math.abs(l.center - center) < 8)
      if (line) {
        line.left = Math.min(line.left, left)
        line.right = Math.max(line.right, right)
      } else lines.push({ center, left, right })
    }
  }
  return lines.map((l) => ({
    top: Math.round(l.center - LINE_HEIGHT / 2),
    left: l.left - 2,
    width: l.right - l.left + 4,
  }))
}

function Highlights({
  hovered,
  onChip,
}: {
  hovered: string | null
  onChip: (inside: boolean) => void
}) {
  const { pins, flash, remove } = usePins()
  const { column, tick } = useStage()
  const [layout, setLayout] = useState<
    ReadonlyArray<{ pin: Pin; lines: Line[]; bubble: boolean }>
  >([])
  useLayoutEffect(() => {
    const el = column.current
    if (!el) return
    setLayout(
      pins
        .filter((p) => p.range)
        .map((pin) => ({ pin, lines: linesOf(el, pin.id), bubble: inBubble(el, pin.id) })),
    )
  }, [pins, tick, column])

  const chipOf = layout.find((l) => l.pin.id === hovered)
  const first = chipOf?.lines[0]
  return (
    <div className="proto-highlights" aria-hidden={!chipOf}>
      {layout.flatMap(({ pin, lines, bubble }) =>
        lines.map((line, index) => (
          <span
            key={`${pin.id}-${index}`}
            className="proto-highlight"
            data-bubble={bubble || undefined}
            data-hover={hovered === pin.id || undefined}
            data-flash={flash === pin.id || undefined}
            style={{ top: line.top, left: line.left, width: line.width, height: LINE_HEIGHT }}
          />
        )),
      )}
      {chipOf && first && (
        <button
          key={chipOf.pin.id}
          type="button"
          className="proto-unpin"
          style={{ top: first.top - 30, left: first.left }}
          onPointerEnter={() => onChip(true)}
          onPointerLeave={() => onChip(false)}
          onClick={() => {
            remove(chipOf.pin.id)
            onChip(false)
          }}
        >
          <Glyph icon="pushPinSlash" size={12} />
          Unpin
        </button>
      )}
    </div>
  )
}

function offsetOf(node: Node, offset: number): number | null {
  const element = node instanceof Element ? node : node.parentElement
  if (!element) return null
  if (element.hasAttribute("data-msg-body")) {
    const paras = [...element.querySelectorAll<HTMLElement>("p[data-base]")]
    const next = element.childNodes[offset]
    if (next instanceof HTMLElement && next.dataset["base"]) return Number(next.dataset["base"])
    const last = paras.at(-1)
    return last ? Number(last.dataset["base"]) + (last.textContent ?? "").length : null
  }
  const para = element.closest<HTMLElement>("p[data-base]")
  if (!para) return null
  const range = document.createRange()
  range.setStart(para, 0)
  range.setEnd(node, offset)
  return Number(para.dataset["base"]) + range.toString().length
}

interface MenuState {
  readonly left: number
  readonly top: number
  readonly words: number
  readonly pin: Omit<Pin, "id">
}

function SelectionMenu({
  menu,
  onClose,
}: {
  menu: MenuState
  onClose: () => void
}) {
  const { add } = usePins()
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const onDown = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) onClose()
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose()
    }
    document.addEventListener("pointerdown", onDown)
    document.addEventListener("keydown", onKey)
    return () => {
      document.removeEventListener("pointerdown", onDown)
      document.removeEventListener("keydown", onKey)
    }
  }, [onClose])
  return (
    <div
      ref={root}
      className="proto-menu proto-selmenu"
      role="menu"
      style={{ left: menu.left, top: menu.top }}
      onPointerDown={(event) => event.preventDefault()}
      onPointerUp={(event) => event.stopPropagation()}
    >
      <div className="proto-menu__label">
        {menu.words} word{menu.words === 1 ? "" : "s"} selected
      </div>
      <button
        type="button"
        role="menuitem"
        className="proto-menu__item"
        onClick={() => {
          add(menu.pin)
          getSelection()?.removeAllRanges()
          onClose()
        }}
      >
        <Glyph icon="pushPin" />
        Pin selection
      </button>
    </div>
  )
}

function useLitTurn(): number {
  const { scroller, tick } = useStage()
  const [lit, setLit] = useState(TURNS.length - 1)
  useLayoutEffect(() => {
    const el = scroller.current
    if (!el) return
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 4) {
      setLit(TURNS.length - 1)
      return
    }
    const line = el.getBoundingClientRect().top + el.clientHeight / 3
    let found = 0
    for (const turn of TURNS) {
      const node = el.querySelector(`[data-msg="${turn.user.id}"]`)
      if (node && node.getBoundingClientRect().top <= line) found = turn.index
    }
    setLit(found)
  }, [tick, scroller])
  return lit
}

function Marks() {
  const { scroller, holdSide } = useStage()
  const { pins } = usePins()
  const lit = useLitTurn()
  const [hover, setHover] = useState<number | null>(null)
  const column = useRef<HTMLDivElement>(null)
  const [cardTop, setCardTop] = useState(0)

  const pinsOf = (index: number) =>
    pins.filter((pin) => pin.messageId.startsWith(`t${index}-`))

  const enter = (index: number, cell: HTMLElement) => {
    setHover(index)
    holdSide(true)
    const box = column.current!.getBoundingClientRect()
    const rect = cell.getBoundingClientRect()
    setCardTop(rect.top + rect.height / 2 - box.top)
  }

  const turn = hover === null ? null : TURNS[hover]!
  const turnPins = hover === null ? [] : pinsOf(hover)
  // A pinned question shows on its own bubble, so the list keeps only what else the turn pins.
  const userPinned = turnPins.some((pin) => pin.messageId === turn?.user.id && !pin.range)
  const listed = turnPins.filter((pin) => !(pin.messageId === turn?.user.id && !pin.range))
  return (
    <div className="proto-marks">
      <div
        ref={column}
        className="proto-marks__column"
        onPointerLeave={() => {
          setHover(null)
          holdSide(false)
        }}
      >
        {TURNS.map((t) => (
          <div
            key={t.index}
            className="proto-marks__cell"
            data-lit={lit === t.index || undefined}
            data-near={hover === null ? undefined : Math.min(Math.abs(hover - t.index), 3)}
            data-pinned={pinsOf(t.index).length > 0 ? "" : undefined}
            onPointerEnter={(event) => enter(t.index, event.currentTarget)}
            onClick={() =>
              scroller.current
                ?.querySelector(`[data-msg="${t.user.id}"]`)
                ?.scrollIntoView({ block: "start", behavior: "smooth" })
            }
          >
            <span className="proto-marks__mark" />
          </div>
        ))}
        {turn && (
          <div className="proto-card proto-marks__card" style={{ top: cardTop }}>
            <div className="proto-marks__ask">
              {userPinned && <Glyph icon="pushPinFill" size={12} />}
              <p className="proto-marks__bubble">{turn.user.paras.map(plain).join(" ")}</p>
            </div>
            {listed.length > 0 ? (
              <ul className="proto-marks__pins">
                {listed.map((pin) => (
                  <li key={pin.id}>
                    <Glyph icon="pushPinFill" size={12} />
                    <span>{pin.quote}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="proto-marks__answer">{turn.answer.paras.map(plain).join(" ")}</p>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

function Side({ revealed }: { revealed: boolean }) {
  const { variant } = useStage()
  return (
    <div
      className="proto-side"
      data-revealed={revealed || undefined}
      data-variant-mark={variant.pinMark}
    >
      <div className="proto-side__buttons">
        <button type="button" className="proto-ghost proto-side__button" title="Terminal">
          <Glyph icon="terminal" />
        </button>
        <button type="button" className="proto-ghost proto-side__button" title="Changes">
          <Glyph icon="gitDiff" />
        </button>
        {variant.SideButtons && <variant.SideButtons />}
      </div>
      <Marks />
    </div>
  )
}

function Composer() {
  return (
    <div className="proto-composer">
      <div className="proto-composer__box">
        <span className="proto-composer__placeholder">Ask the agent, @ to mention a file</span>
        <span className="proto-composer__send">
          <Glyph icon="caretUp" size={14} />
        </span>
      </div>
    </div>
  )
}

export function Stage({ variant }: { variant: Variant }) {
  const scroller = useRef<HTMLDivElement>(null)
  const column = useRef<HTMLDivElement>(null)
  const transcript = useRef<HTMLDivElement>(null)
  const [tick, setTick] = useState(0)
  const [near, setNear] = useState(false)
  const [held, setHeld] = useState(0)
  const [menu, setMenu] = useState<MenuState | null>(null)
  const [hoveredPin, setHoveredPin] = useState<string | null>(null)
  const hideChip = useRef<ReturnType<typeof setTimeout>>(undefined)
  const keepChip = (keep: boolean, id?: string) => {
    clearTimeout(hideChip.current)
    if (keep) {
      if (id) setHoveredPin(id)
    } else hideChip.current = setTimeout(() => setHoveredPin(null), 250)
  }
  const leave = useRef<ReturnType<typeof setTimeout>>(undefined)

  useEffect(() => {
    const el = scroller.current!
    el.scrollTop = el.scrollHeight
    const bump = () => setTick((t) => t + 1)
    el.addEventListener("scroll", bump, { passive: true })
    const observer = new ResizeObserver(bump)
    observer.observe(el)
    observer.observe(column.current!)
    return () => {
      el.removeEventListener("scroll", bump)
      observer.disconnect()
    }
  }, [])

  const onPointerMove = (event: React.PointerEvent) => {
    const rect = transcript.current!.getBoundingClientRect()
    const gutter = (rect.width - Math.min(rect.width, 928)) / 2 + 24
    const inside = event.clientX >= rect.right - Math.max(64, gutter) && event.clientY < rect.bottom
    clearTimeout(leave.current)
    if (inside) setNear(true)
    else leave.current = setTimeout(() => setNear(false), 220)
  }

  const onPointerUp = () => {
    setTimeout(() => {
      const selection = getSelection()
      if (!selection || selection.isCollapsed || selection.rangeCount === 0) return
      const range = selection.getRangeAt(0)
      const bodyOf = (node: Node) =>
        (node instanceof Element ? node : node.parentElement)?.closest("[data-msg-body]")
      const body = bodyOf(range.startContainer)
      if (!body || body !== bodyOf(range.endContainer)) return
      const start = offsetOf(range.startContainer, range.startOffset)
      const end = offsetOf(range.endContainer, range.endOffset)
      const quote = selection.toString().trim()
      if (start === null || end === null || end <= start || !quote) return
      const rects = range.getClientRects()
      const last = rects[rects.length - 1]!
      const box = column.current!.getBoundingClientRect()
      setMenu({
        left: Math.min(last.right - box.left - 12, box.width - 196),
        top: last.bottom - box.top + 6,
        words: quote.split(/\s+/).length,
        pin: { messageId: body.getAttribute("data-msg-body")!, range: { start, end }, quote },
      })
    })
  }

  const api: StageApi = {
    scroller,
    column,
    variant,
    tick,
    holdSide: (h) => setHeld((n) => Math.max(0, n + (h ? 1 : -1))),
  }

  return (
    <StageContext value={api}>
      <main
        className="proto-stage"
        data-variant={variant.slug}
        data-actions={variant.actions ?? "inline"}
      >
        <div
          ref={transcript}
          className="proto-transcript"
          onPointerMove={onPointerMove}
          onPointerLeave={() => {
            clearTimeout(leave.current)
            leave.current = setTimeout(() => setNear(false), 220)
          }}
        >
          <div ref={scroller} className="proto-scroller">
            <div
              ref={column}
              className="proto-column"
              onPointerUp={onPointerUp}
              onPointerMove={(event) => {
                const mark = (event.target as Element).closest?.("mark[data-pin]")
                if (mark) keepChip(true, mark.getAttribute("data-pin")!)
                else if (!(event.target as Element).closest?.(".proto-unpin")) keepChip(false)
              }}
              onPointerLeave={() => keepChip(false)}
            >
              <Highlights
                hovered={hoveredPin}
                onChip={(inside) => keepChip(inside, inside ? (hoveredPin ?? undefined) : undefined)}
              />
              {TURNS.map((turn) => (
                <section key={turn.index} className="proto-turn">
                  <MessageView message={turn.user} />
                  <div className="proto-work">
                    <Glyph icon="check" size={12} />
                    <span>{turn.work}</span>
                  </div>
                  <MessageView message={turn.answer} />
                </section>
              ))}
              {menu && <SelectionMenu menu={menu} onClose={() => setMenu(null)} />}
            </div>
          </div>
          <Side revealed={near || held > 0} />
          {variant.Overlay && <variant.Overlay />}
        </div>
        <Composer />
      </main>
    </StageContext>
  )
}

export function StageWithPins({ variant }: { variant: Variant }) {
  return (
    <PinsProvider>
      <Stage variant={variant} />
    </PinsProvider>
  )
}
