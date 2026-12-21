// PROTOTYPE for #925, throwaway: lives only on branch prototype/925-agent-page-feedback.
import { Icon, IconButton } from "@ivin/kit"
import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react"
import { addressParts } from "../rules/web-address.ts"
import "../ui/web-page-bar.css"
import "./agent-feedback-prototype.css"

// On for every build of this branch, which is never merged.
export const AGENT_FEEDBACK_PROTOTYPE = true

const VARIANTS = [
  { key: "C", name: "Spotlight (first round)" },
  { key: "C1", name: "Outline and label" },
  { key: "C2", name: "Cursor and label" },
  { key: "C3", name: "Cursor and outline" },
] as const
type VariantKey = (typeof VARIANTS)[number]["key"]

type Kind = "read" | "click" | "type" | "press" | "screenshot"
interface Rect {
  readonly x: number
  readonly y: number
  readonly w: number
  readonly h: number
}
interface Activity {
  readonly kind: Kind
  readonly label: string
}
interface Highlight {
  readonly id: number
  readonly kind: Kind
  readonly rect: Rect
  readonly text: string
}

const LINGER_MS = 1200
const GLIDE_MS = 300
const STORAGE_KEY = "ivin-prototype-925"

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms))

function FakeSite({ query, composeOpen }: { query: string; composeOpen: boolean }) {
  return (
    <div className="proto-site">
      <header className="proto-site__head">
        <span className="proto-site__logo">Northwind Mail</span>
        <input
          data-ref="search"
          className="proto-site__search"
          placeholder="Search mail"
          value={query}
          readOnly
        />
        <span className="proto-site__avatar">JD</span>
      </header>
      <div className="proto-site__body">
        <nav className="proto-site__nav">
          <button data-ref="compose" className="proto-site__compose" type="button">
            Compose
          </button>
          <a>Inbox</a>
          <a>Starred</a>
          <a>Sent</a>
          <a>Drafts</a>
        </nav>
        <ul className="proto-site__list">
          {[
            ["Accounting", "Invoice for March", "Please find attached the invoice for March…"],
            ["Léa Martin", "Re: kickoff", "Works for me, see you Thursday."],
            ["GitHub", "[pchmn-labs/ivin] PR #924", "CodeRabbit left 3 comments."],
            ["Stripe", "Your receipt", "Receipt #1043 for €49.00"],
            ["Calendar", "Standup moved", "Standup moves to 10:15 starting Monday."],
            ["Accounting", "Invoice for February", "Reminder: the invoice is due on…"],
          ].map(([from, subject, preview], index) => (
            <li key={subject} data-ref={index === 0 ? "first-row" : undefined}>
              <b>{from}</b>
              <span>
                {subject} <i>— {preview}</i>
              </span>
            </li>
          ))}
        </ul>
        {composeOpen && (
          <div className="proto-site__composer">
            <b>New message</b>
            <span>To</span>
            <span>Subject</span>
          </div>
        )}
      </div>
    </div>
  )
}

function Bar({
  url,
  variant,
  activity,
  lastLabel,
}: {
  url: string
  variant: VariantKey
  activity: Activity | null
  lastLabel: string
}) {
  const { host, rest } = addressParts(url)
  const on = activity !== null
  const agentMark = false
  return (
    <div className="iv-web-page-bar proto-bar" data-variant={variant} data-on={on || undefined}>
      <IconButton icon="arrow-left" label="Back" size="sm" disabled onClick={() => {}} />
      <IconButton icon="arrow-right" label="Forward" size="sm" disabled onClick={() => {}} />
      <IconButton icon="restart" label="Reload" size="sm" onClick={() => {}} />
      <span className="iv-web-page-bar__mark proto-bar__mark" data-agent={agentMark || undefined}>
        <Icon name={agentMark ? "robot" : "globe"} size={14} />
      </span>
      {on ? (
        <span className="iv-web-page-bar__address proto-bar__agent-line" role="status">
          <Icon name="robot" size={14} />
          <span>Agent</span>
          <span className="proto-bar__agent-what">{activity.label}</span>
        </span>
      ) : (
        <span className="iv-web-page-bar__address">
          <span className="iv-web-page-bar__host">{host}</span>
          <span className="iv-web-page-bar__rest">{rest}</span>
        </span>
      )}
      <IconButton icon="external-link" label="Open in default browser" size="sm" onClick={() => {}} />
    </div>
  )
}

function rectStyle(rect: Rect, pad = 0): CSSProperties {
  return {
    left: rect.x - pad,
    top: rect.y - pad,
    width: rect.w + pad * 2,
    height: rect.h + pad * 2,
  }
}

function actionText(highlight: Highlight) {
  if (highlight.kind === "click") return "Click"
  if (highlight.kind === "press") return "Press Enter"
  return `Type “${highlight.text}”`
}

const onElement = (highlight: Highlight | null): highlight is Highlight =>
  highlight !== null && highlight.kind !== "screenshot" && highlight.kind !== "read"

function ShotCard({ shot }: { shot: number | null }) {
  if (shot === null) return null
  return (
    <div key={shot} className="proto-c-shot">
      <Icon name="eye" size={14} />
      <span>Screenshot sent to the agent</span>
    </div>
  )
}

function OverlayC1({ active, highlight, shot }: OverlayProps) {
  return (
    <>
      {active && <div className="proto-c-strip" />}
      {onElement(highlight) && (
        <div key={highlight.id} className="proto-c1-outline" style={rectStyle(highlight.rect, 4)}>
          <span className="proto-c1-label">{actionText(highlight)}</span>
        </div>
      )}
      <ShotCard shot={shot} />
    </>
  )
}

function AgentCursor({ active, highlight, cursor }: OverlayProps) {
  if (cursor === null) return null
  return (
    <div
      className="proto-c2-cursor"
      data-hidden={!active || undefined}
      data-flip={cursor.flip || undefined}
      style={{ transform: `translate(${cursor.x}px, ${cursor.y}px)` }}
    >
      <svg width="20" height="22" viewBox="0 0 20 22" aria-hidden>
        <path d="M3 2.2v15.6c0 .5.6.8 1 .4l3.6-3.3 2.4 5.6c.2.4.6.6 1 .4l1.9-.8c.4-.2.6-.6.4-1l-2.4-5.5h4.9c.5 0 .8-.6.4-1L4 1.8c-.4-.3-1-.1-1 .4Z" />
      </svg>
      {onElement(highlight) && (
        <span key={highlight.id} className="proto-c2-label">
          <span className="proto-c2-label__dot" />
          {highlight.kind === "click" ? "Clicking" : highlight.kind === "press" ? "Pressing Enter" : "Typing"}
        </span>
      )}
    </div>
  )
}

function OverlayC2(props: OverlayProps) {
  const { active, highlight, shot } = props
  return (
    <>
      {active && <div className="proto-c-strip" />}
      <AgentCursor {...props} />
      {highlight !== null && highlight.kind === "click" && (
        <div
          key={highlight.id}
          className="proto-c2-press"
          style={{ left: highlight.rect.x + highlight.rect.w / 2, top: highlight.rect.y + highlight.rect.h / 2 }}
        />
      )}
      <ShotCard shot={shot} />
    </>
  )
}

function OverlayC3(props: OverlayProps) {
  const { active, highlight, shot } = props
  return (
    <>
      {active && <div className="proto-c-strip" />}
      {onElement(highlight) && (
        <div
          key={highlight.id}
          className="proto-c1-outline proto-c3-outline"
          style={rectStyle(highlight.rect, 4)}
        />
      )}
      <AgentCursor {...props} />
      <ShotCard shot={shot} />
    </>
  )
}

function OverlayC({ active, highlight, shot }: OverlayProps) {
  const lit = highlight !== null && highlight.kind !== "screenshot" && highlight.kind !== "read"
  return (
    <>
      {active && <div className="proto-c-strip" />}
      {lit && (
        <div key={highlight.id} className="proto-c-spot" style={rectStyle(highlight.rect, 6)}>
          <span className="proto-c-callout">
            {actionText(highlight)}
          </span>
        </div>
      )}
      {shot !== null && (
        <div key={shot} className="proto-c-shot">
          <Icon name="eye" size={14} />
          <span>Screenshot sent to the agent</span>
        </div>
      )}
    </>
  )
}

interface OverlayProps {
  readonly active: boolean
  readonly highlight: Highlight | null
  readonly shot: number | null
  readonly cursor: { x: number; y: number; flip: boolean } | null
}

function readStored(): { variant: VariantKey; reduced: boolean } {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}") as {
      variant?: VariantKey
      reduced?: boolean
    }
    return { variant: VARIANTS.some((v) => v.key === raw.variant) ? raw.variant! : "C1", reduced: raw.reduced ?? false }
  } catch {
    return { variant: "C1", reduced: false }
  }
}

export function AgentFeedbackPrototype({ url }: { url: string }) {
  const [stored] = useState(readStored)
  const [variant, setVariant] = useState<VariantKey>(stored.variant)
  const [forceReduced, setForceReduced] = useState(stored.reduced)
  const [systemReduced] = useState(
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  )
  const reduced = forceReduced || systemReduced
  const [activity, setActivity] = useState<Activity | null>(null)
  const [lastLabel, setLastLabel] = useState("Idle")
  const [highlight, setHighlight] = useState<Highlight | null>(null)
  const [shot, setShot] = useState<number | null>(null)
  const [cursor, setCursor] = useState<{ x: number; y: number; flip: boolean } | null>(null)
  const [query, setQuery] = useState("")
  const [composeOpen, setComposeOpen] = useState(false)
  const page = useRef<HTMLDivElement>(null)
  const lingerTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const counter = useRef(0)
  const busy = useRef(false)

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ variant, reduced: forceReduced }))
  }, [variant, forceReduced])

  const cycle = useCallback((step: number) => {
    setVariant((current) => {
      const index = VARIANTS.findIndex((v) => v.key === current)
      return VARIANTS[(index + step + VARIANTS.length) % VARIANTS.length]!.key
    })
  }, [])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      if (target?.closest("input, textarea, [contenteditable]")) return
      if (event.key === "ArrowLeft") cycle(-1)
      if (event.key === "ArrowRight") cycle(1)
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [cycle])

  const rectOf = (ref: string): Rect | null => {
    const root = page.current
    const element = root?.querySelector(`[data-ref="${ref}"]`)
    if (root == null || element == null) return null
    const outer = root.getBoundingClientRect()
    const inner = element.getBoundingClientRect()
    return { x: inner.left - outer.left, y: inner.top - outer.top, w: inner.width, h: inner.height }
  }

  const begin = (kind: Kind, label: string) => {
    if (lingerTimer.current !== null) clearTimeout(lingerTimer.current)
    setActivity({ kind, label })
    setLastLabel(label)
  }
  const end = () => {
    lingerTimer.current = setTimeout(() => {
      setActivity(null)
      setHighlight(null)
      setLastLabel("Idle")
    }, LINGER_MS)
  }
  const mark = (kind: Kind, ref: string, text = "") => {
    const rect = rectOf(ref)
    if (rect === null) return
    counter.current += 1
    setHighlight({ id: counter.current, kind, rect, text })
    const x = rect.x + rect.w / 2
    setCursor({ x, y: rect.y + rect.h / 2, flip: x > (page.current?.clientWidth ?? 0) - 190 })
  }

  const steps: Record<Kind, () => Promise<void>> = {
    read: async () => {
      begin("read", "Reading the page")
      await sleep(900)
    },
    click: async () => {
      begin("click", "Clicking “Compose”")
      mark("click", "compose")
      await sleep(reduced ? 0 : GLIDE_MS)
      setComposeOpen((open) => !open)
      await sleep(500)
    },
    type: async () => {
      const text = "invoice march"
      begin("type", "Typing in “Search mail”")
      mark("type", "search", text)
      await sleep(reduced ? 0 : GLIDE_MS)
      setQuery("")
      for (let i = 1; i <= text.length; i++) {
        setQuery(text.slice(0, i))
        await sleep(45)
      }
      await sleep(300)
    },
    press: async () => {
      begin("press", "Pressing Enter in “Search mail”")
      mark("press", "search")
      await sleep(700)
    },
    screenshot: async () => {
      begin("screenshot", "Taking a screenshot")
      await sleep(250)
      // The capture is taken before the cue plays, so the cue never lands in the image.
      counter.current += 1
      setShot(counter.current)
      setLastLabel("Screenshot taken")
      await sleep(700)
    },
  }

  const run = async (kinds: ReadonlyArray<Kind>) => {
    if (busy.current) return
    busy.current = true
    for (const kind of kinds) {
      await steps[kind]()
      await sleep(250)
    }
    end()
    busy.current = false
  }

  const variantName = VARIANTS.find((v) => v.key === variant)!.name
  const overlayProps: OverlayProps = {
    active: activity !== null,
    highlight,
    shot,
    cursor,
  }
  return (
    <div className="iv-web-page proto-root" data-reduced={reduced || undefined}>
      <Bar url={url} variant={variant} activity={activity} lastLabel={lastLabel} />
      <div ref={page} className="iv-web-page__page proto-page">
        <FakeSite query={query} composeOpen={composeOpen} />
        <div className="proto-overlay" aria-hidden>
          {variant === "C" && <OverlayC {...overlayProps} />}
          {variant === "C1" && <OverlayC1 {...overlayProps} />}
          {variant === "C2" && <OverlayC2 {...overlayProps} />}
          {variant === "C3" && <OverlayC3 {...overlayProps} />}
        </div>
      </div>
      <div className="proto-switcher">
        <button type="button" onClick={() => cycle(-1)} aria-label="Previous variant">
          ←
        </button>
        <span className="proto-switcher__label">
          {variant} ({variantName})
        </span>
        <button type="button" onClick={() => cycle(1)} aria-label="Next variant">
          →
        </button>
        <span className="proto-switcher__sep" />
        {(["read", "click", "type", "press", "screenshot"] as const).map((kind) => (
          <button key={kind} type="button" onClick={() => void run([kind])}>
            {kind}
          </button>
        ))}
        <button
          type="button"
          onClick={() => void run(["read", "type", "press", "click", "screenshot"])}
        >
          sequence
        </button>
        <span className="proto-switcher__sep" />
        <label>
          <input
            type="checkbox"
            checked={forceReduced}
            onChange={(event) => setForceReduced(event.target.checked)}
          />
          reduced motion
        </label>
      </div>
    </div>
  )
}
