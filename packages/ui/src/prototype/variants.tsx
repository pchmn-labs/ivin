import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react"
import { Icon, type IconName } from "../core/components/icon/icon.tsx"

interface Action {
  readonly title: string
  readonly icon: IconName
}

// Two plugins' actions, in the order they were added.
const ACTIONS: ReadonlyArray<Action> = [
  { title: "Pin", icon: "pin" },
  { title: "Quote", icon: "quote" },
]

interface Selected {
  readonly text: string
  readonly box: DOMRect
  readonly first: DOMRect
  readonly last: DOMRect
}

type BarProps = {
  readonly selected: Selected
  readonly stage: DOMRect
  readonly onRun: (action: Action) => void
}

function useSelection(transcript: React.RefObject<HTMLElement | null>) {
  const [selected, setSelected] = useState<Selected | null>(null)
  const bar = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const onDown = (event: PointerEvent) => {
      if (bar.current?.contains(event.target as Node)) return
      setSelected(null)
    }
    const onUp = () => {
      const selection = document.getSelection()
      if (!selection || selection.isCollapsed || selection.rangeCount === 0) return
      const { anchorNode, focusNode } = selection
      const list = transcript.current
      if (!list || !anchorNode || !focusNode) return
      if (!list.contains(anchorNode) || !list.contains(focusNode)) return
      const text = selection.toString().trim()
      if (text === "") return
      const range = selection.getRangeAt(0)
      const rects = [...range.getClientRects()].filter((rect) => rect.width > 1)
      if (rects.length === 0) return
      setSelected({
        text,
        box: range.getBoundingClientRect(),
        first: rects[0]!,
        last: rects.at(-1)!,
      })
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSelected(null)
    }
    document.addEventListener("pointerdown", onDown, true)
    window.addEventListener("pointerup", onUp)
    document.addEventListener("keydown", onKey, true)
    return () => {
      document.removeEventListener("pointerdown", onDown, true)
      window.removeEventListener("pointerup", onUp)
      document.removeEventListener("keydown", onKey, true)
    }
  }, [transcript])
  return { selected, close: () => setSelected(null), bar }
}

// One tab stop; the arrows move between the actions.
function useRoving(count: number, vertical = false) {
  const [focused, setFocused] = useState(0)
  const onKeyDown = (event: React.KeyboardEvent<HTMLElement>) => {
    const next = vertical ? "ArrowDown" : "ArrowRight"
    const previous = vertical ? "ArrowUp" : "ArrowLeft"
    if (event.key !== next && event.key !== previous) return
    event.preventDefault()
    const to = (focused + (event.key === next ? 1 : -1) + count) % count
    setFocused(to)
    event.currentTarget.querySelectorAll<HTMLElement>("[data-action]")[to]?.focus()
  }
  return { tabIndex: (index: number) => (index === focused ? 0 : -1), onKeyDown }
}

// Above the selection, flipped under it when the top of the transcript is too close.
function place(selected: Selected, stage: DOMRect, size: { w: number; h: number }, x: number) {
  const gap = 8
  const above = selected.first.top - stage.top - size.h - gap
  const top = above >= gap ? above : selected.last.bottom - stage.top + gap
  const left = Math.min(Math.max(x - stage.left - size.w / 2, gap), stage.width - size.w - gap)
  return { top, left, side: above >= gap ? "above" : "below" }
}

function Positioned({
  children,
  at,
  className,
  bar,
}: {
  children: ReactNode
  at: (size: { w: number; h: number }) => { top: number; left: number; side: string }
  className: string
  bar: React.RefObject<HTMLDivElement | null>
}) {
  const [spot, setSpot] = useState<{ top: number; left: number; side: string } | null>(null)
  useLayoutEffect(() => {
    const element = bar.current
    if (element) setSpot(at({ w: element.offsetWidth, h: element.offsetHeight }))
  }, [])
  return (
    <div
      ref={bar}
      className={className}
      data-side={spot?.side}
      style={{
        top: spot?.top ?? -999,
        left: spot?.left ?? -999,
        visibility: spot ? "visible" : "hidden",
      }}
      onMouseDown={(event) => event.preventDefault()}
    >
      {children}
    </div>
  )
}

function Labels({
  selected,
  stage,
  onRun,
  bar,
}: BarProps & { bar: React.RefObject<HTMLDivElement | null> }) {
  const roving = useRoving(ACTIONS.length)
  return (
    <Positioned
      bar={bar}
      className="proto-bar proto-bar--labels"
      at={(size) => place(selected, stage, size, selected.box.left + selected.box.width / 2)}
    >
      <div
        role="toolbar"
        aria-label="Actions on the selected text"
        className="proto-bar__row"
        onKeyDown={roving.onKeyDown}
      >
        {ACTIONS.map((action, index) => (
          <button
            key={action.title}
            type="button"
            data-action
            tabIndex={roving.tabIndex(index)}
            className="proto-action proto-action--label"
            onClick={() => onRun(action)}
          >
            <Icon name={action.icon} size={14} />
            {action.title}
          </button>
        ))}
      </div>
    </Positioned>
  )
}

function Icons({
  selected,
  stage,
  onRun,
  bar,
}: BarProps & { bar: React.RefObject<HTMLDivElement | null> }) {
  const roving = useRoving(ACTIONS.length)
  const [hint, setHint] = useState<string | null>(null)
  return (
    <Positioned
      bar={bar}
      className="proto-bar proto-bar--icons"
      // Above the selection, over the column where the pointer let go.
      at={(size) => place(selected, stage, size, selected.last.right)}
    >
      <div
        role="toolbar"
        aria-label="Actions on the selected text"
        className="proto-bar__row"
        onKeyDown={roving.onKeyDown}
      >
        {ACTIONS.map((action, index) => (
          <button
            key={action.title}
            type="button"
            data-action
            aria-label={action.title}
            tabIndex={roving.tabIndex(index)}
            className="proto-action proto-action--icon"
            onPointerEnter={() => setHint(action.title)}
            onPointerLeave={() => setHint(null)}
            onFocus={() => setHint(action.title)}
            onBlur={() => setHint(null)}
            onClick={() => onRun(action)}
          >
            <Icon name={action.icon} size={16} />
          </button>
        ))}
      </div>
      {hint && <div className="proto-bar__hint">{hint}</div>}
    </Positioned>
  )
}

function Menu({
  selected,
  stage,
  onRun,
  bar,
}: BarProps & { bar: React.RefObject<HTMLDivElement | null> }) {
  const roving = useRoving(ACTIONS.length, true)
  const lines = selected.text.split(/\s+/).length
  return (
    <Positioned
      bar={bar}
      className="proto-bar proto-bar--menu"
      // Under the last line, starting where the pointer let go.
      at={(size) => {
        const gap = 6
        const below = selected.last.bottom - stage.top + gap
        const top =
          below + size.h <= stage.height - gap
            ? below
            : selected.first.top - stage.top - size.h - gap
        const left = Math.min(
          Math.max(selected.last.right - stage.left - 12, gap),
          stage.width - size.w - gap,
        )
        return { top, left, side: top === below ? "below" : "above" }
      }}
    >
      <div className="proto-bar__head">
        {lines} {lines === 1 ? "word" : "words"} selected
      </div>
      <div
        role="toolbar"
        aria-orientation="vertical"
        aria-label="Actions on the selected text"
        onKeyDown={roving.onKeyDown}
      >
        {ACTIONS.map((action, index) => (
          <button
            key={action.title}
            type="button"
            data-action
            tabIndex={roving.tabIndex(index)}
            className="proto-action proto-action--row"
            onClick={() => onRun(action)}
          >
            <Icon name={action.icon} size={14} />
            <span>{action.title}</span>
          </button>
        ))}
      </div>
    </Positioned>
  )
}

function Chat({ Bar }: { Bar: typeof Labels }) {
  const stageRef = useRef<HTMLDivElement>(null)
  const transcript = useRef<HTMLDivElement>(null)
  const { selected, close, bar } = useSelection(transcript)
  const [draft, setDraft] = useState("")
  const [toast, setToast] = useState<string | null>(null)
  useEffect(() => {
    if (toast === null) return
    const timer = setTimeout(() => setToast(null), 2400)
    return () => clearTimeout(timer)
  }, [toast])
  const run = (action: Action) => {
    if (!selected) return
    if (action.title === "Quote")
      setDraft(
        (text) =>
          `${text}${selected.text
            .split("\n")
            .map((line) => `> ${line}`)
            .join("\n")}\n\n`,
      )
    else
      setToast(
        `Pinned "${selected.text.length > 48 ? `${selected.text.slice(0, 48)}…` : selected.text}"`,
      )
    close()
  }
  return (
    <div className="proto-chat" ref={stageRef}>
      <div className="proto-transcript" ref={transcript}>
        <div className="proto-column">
          <div className="proto-user">
            The checkout total is off by a few cents when a coupon and a gift card are both applied.
            Can you find where the rounding happens and fix it?
          </div>
          <div className="proto-turn">
            <span className="proto-turn__mark">
              <Icon name="check" size={12} />
            </span>
            Worked 2m 14s · 6 tool calls
          </div>
          <div className="proto-answer">
            <p>
              The rounding happens twice. <code>applyCoupon</code> rounds the discounted subtotal to
              cents, then <code>applyGiftCard</code> subtracts the card's balance from that rounded
              value and rounds again, so a half-cent can be lost or gained at each step.
            </p>
            <p>
              I moved both computations to integer cents in <code>src/cart/totals.ts</code>: prices
              are converted once when the cart loads, every discount works on whole cents, and the
              total is formatted only for display.
            </p>
            <ul>
              <li>
                <code>totals.ts</code>: <code>toCents</code> and <code>fromCents</code>, used at the
                edges only.
              </li>
              <li>
                <code>coupon.ts</code>: a percentage coupon now rounds half to even, as the payment
                provider does.
              </li>
              <li>
                <code>totals.test.ts</code>: the case from the bug report, €19.99 with 15% off and a
                €5 card.
              </li>
            </ul>
            <pre>
              <code>{`const total = toCents(subtotal) - percentOff(subtotal, coupon) - card.balance`}</code>
            </pre>
            <p>
              The 214 cart tests pass. The receipt email reads the same formatted total, so it needs
              no change.
            </p>
          </div>
          <div className="proto-user">Does the refund path go through the same code?</div>
          <div className="proto-answer">
            <p>
              Not yet. <code>refundOrder</code> still recomputes the total from the stored floats,
              so a refund can be a cent off the charge. I can move it to the stored cents next; it
              touches the orders table, so it needs a migration.
            </p>
          </div>
        </div>
      </div>
      <div className="proto-composer">
        <textarea
          className="proto-composer__field"
          placeholder="Ask the agent, paste an image, /skills, @files"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          rows={draft === "" ? 1 : Math.min(6, draft.split("\n").length)}
        />
        <div className="proto-composer__foot">Opus 5.5 · High · Auto</div>
      </div>
      {toast && <div className="proto-toast">{toast}</div>}
      {selected && stageRef.current && (
        <Bar
          key={selected.text + selected.first.top}
          selected={selected}
          stage={stageRef.current.getBoundingClientRect()}
          onRun={run}
          bar={bar}
        />
      )}
    </div>
  )
}

export const VARIANTS: ReadonlyArray<{ readonly name: string; readonly render: () => ReactNode }> =
  [
    { name: "Labels", render: () => <Chat Bar={Labels} /> },
    { name: "Icons", render: () => <Chat Bar={Icons} /> },
    { name: "Menu", render: () => <Chat Bar={Menu} /> },
  ]
