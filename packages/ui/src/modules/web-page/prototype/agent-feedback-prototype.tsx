// PROTOTYPE for #925, throwaway: lives only on branch prototype/925-agent-page-feedback.
import { Icon, IconButton } from "@ivin/kit"
import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react"
import { addressParts } from "../rules/web-address.ts"
import "../ui/web-page-bar.css"
import "./agent-feedback-prototype.css"

// On for every build of this branch, which is never merged.
export const AGENT_FEEDBACK_PROTOTYPE = true

const VARIANTS = [
  { key: "A", name: "Comets ring" },
  { key: "B", name: "Agent cursor" },
  { key: "C", name: "Spotlight and strip" },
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
  const agentMark = on && variant !== "C"
  return (
    <div className="iv-web-page-bar proto-bar" data-variant={variant} data-on={on || undefined}>
      <IconButton icon="arrow-left" label="Back" size="sm" disabled onClick={() => {}} />
      <IconButton icon="arrow-right" label="Forward" size="sm" disabled onClick={() => {}} />
      <IconButton icon="restart" label="Reload" size="sm" onClick={() => {}} />
      <span className="iv-web-page-bar__mark proto-bar__mark" data-agent={agentMark || undefined}>
        <Icon name={agentMark ? "robot" : "globe"} size={14} />
      </span>
      {variant === "C" && on ? (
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
      {variant === "A" && (
        <span className="proto-bar__chip" data-on={on || undefined} role="status">
          {on ? activity.label : lastLabel}
        </span>
      )}
      {variant === "B" && <span className="proto-sr" role="status">{on ? `Agent: ${activity.label}` : ""}</span>}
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

function OverlayA({ active, highlight, shot }: OverlayProps) {
  return (
    <>
      {active && (
        <div className="proto-a-ring">
          <div className="proto-a-ring__ring">
            <div className="proto-a-ring__sweep" />
          </div>
        </div>
      )}
      {highlight !== null && highlight.kind !== "screenshot" && highlight.kind !== "read" && (
        <div key={highlight.id} className="proto-a-hl" style={rectStyle(highlight.rect, 4)} />
      )}
      {shot !== null && <div key={shot} className="proto-a-flash" />}
    </>
  )
}

function OverlayB({ active, highlight, shot, cursor }: OverlayProps) {
  return (
    <>
      {active && (
        <>
          <div className="proto-b-edge" />
          <div className="proto-b-badge">
            <span className="proto-b-badge__dot" />
            <Icon name="robot" size={12} />
            Agent
          </div>
        </>
      )}
      {cursor !== null && (
        <svg
          className="proto-b-cursor"
          data-hidden={!active || undefined}
          style={{ transform: `translate(${cursor.x}px, ${cursor.y}px)` }}
          width="18"
          height="22"
          viewBox="0 0 18 22"
          aria-hidden
        >
          <path d="M1 1 L1 17 L5.5 13 L8.5 20.5 L11.5 19.2 L8.6 12 L14.5 12 Z" />
        </svg>
      )}
      {highlight !== null && highlight.kind === "click" && (
        <div
          key={highlight.id}
          className="proto-b-ripple"
          style={{ left: highlight.rect.x + highlight.rect.w / 2, top: highlight.rect.y + highlight.rect.h / 2 }}
        />
      )}
      {highlight !== null && (highlight.kind === "type" || highlight.kind === "press") && (
        <div
          key={highlight.id}
          className="proto-b-keycap"
          style={{ left: highlight.rect.x + highlight.rect.w / 2, top: highlight.rect.y + highlight.rect.h + 8 }}
        >
          {highlight.kind === "press" ? <kbd>↵ Enter</kbd> : <kbd>{highlight.text}</kbd>}
        </div>
      )}
      {shot !== null && (
        <div key={shot} className="proto-b-finder">
          <i />
          <i />
          <i />
          <i />
        </div>
      )}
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
            {highlight.kind === "click"
              ? "Click"
              : highlight.kind === "press"
                ? "Press Enter"
                : `Type “${highlight.text}”`}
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
  readonly cursor: { x: number; y: number } | null
}

function readStored(): { variant: VariantKey; reduced: boolean } {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}") as {
      variant?: VariantKey
      reduced?: boolean
    }
    return { variant: raw.variant ?? "A", reduced: raw.reduced ?? false }
  } catch {
    return { variant: "A", reduced: false }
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
  const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null)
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
    setCursor({ x: rect.x + rect.w / 2, y: rect.y + rect.h / 2 })
  }

  const steps: Record<Kind, () => Promise<void>> = {
    read: async () => {
      begin("read", "Reading the page")
      await sleep(900)
    },
    click: async () => {
      begin("click", "Clicking “Compose”")
      mark("click", "compose")
      await sleep(reduced ? 300 : 450)
      setComposeOpen((open) => !open)
      await sleep(500)
    },
    type: async () => {
      const text = "invoice march"
      begin("type", "Typing in “Search mail”")
      mark("type", "search", text)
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
          {variant === "A" && <OverlayA {...overlayProps} />}
          {variant === "B" && <OverlayB {...overlayProps} />}
          {variant === "C" && <OverlayC {...overlayProps} />}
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
