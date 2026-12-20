// PROTOTYPE — throwaway. Three variants of opening the account's usage from the composer status,
// switched by the floating bar (←/→ or its arrows), with a state picker for each answer.
import { useEffect, useLayoutEffect, useRef, useState } from "react"
import type { ReactNode } from "react"
// @ts-expect-error PROTOTYPE: the host provides react-dom, the root typecheck lacks its types.
import { createPortal } from "react-dom"
import {
  Button,
  Dialog,
  ErrorMessage,
  Icon,
  IconButton,
  Markdown,
  Stack,
  Text,
  Tooltip,
  UsageReportCard,
  parseUsageReport,
  useAccountUsage,
  useSession,
  useUsage,
} from "@ivin/plugin-api/ui"
import type { AccountUsageReading, UsageReport } from "@ivin/plugin-api/ui"
import { contextShare, formatUsage, usageTooltipLines } from "./rules/total-usage.ts"

const CLAUDE = `\`\`\`text
You are currently using your subscription to power your Claude Code usage

Current session: 23% used · 1h 42m of 5h · resets Dec 21 at 3am (Europe/Paris)
Current week (all models): 3% used · day 1 of 7 · resets Dec 27 at 10pm (Europe/Paris)
Current week (Fable): 0% used · resets Dec 27 at 10pm (Europe/Paris)

What's contributing to your usage?
Approximate · sessions on this machine only · shares overlap

Last 24h · 2426 requests · 30 sessions
  45%  Start fresh when you switch tasks · run /clear
  36%  Run fewer sessions at once · up to 7 at once
  Top skills: /implement 27%, /code-review 9%, /ivin-app 1%
  Top subagents: code-review 17%, implement 1%

Last 7d · 19944 requests · 209 sessions
  94%  Check which models your subagents use
  Top skills: /implement 14%, /code-review 7%, /review 4%
\`\`\``

const AGY = `### Session
- Context: 0 / 1048576 tokens (0%)
- Total tokens: 0

### Quota
- **Gemini Models**
  - Weekly Limit Remaining: 76% (resets 2026-12-27 20:35 CET)
  - Five Hour Limit Remaining: 8% (resets 2026-12-21 01:35 CET)
- **Claude and GPT models**
  - Weekly Limit Remaining: 100%
  - Five Hour Limit Remaining: 100%`

const OTHER = "Usage this month: **42%** of your plan.\n\nResets on Jan 1."

const STATES = ["live", "loading", "claude", "agy", "other", "timeout", "failed"] as const
type FakeState = (typeof STATES)[number]
const VARIANTS = [
  { key: "C1", name: "Labelled Usage button" },
  { key: "C2", name: "Status with a chevron" },
  { key: "C3", name: "Last read value as the button" },
  { key: "C4", name: "Last read percent alone" },
] as const

const store = {
  get: (key: string, fallback: string) => {
    try {
      return localStorage.getItem(`prototype-usage-${key}`) ?? fallback
    } catch {
      return fallback
    }
  },
  set: (key: string, value: string) => {
    try {
      localStorage.setItem(`prototype-usage-${key}`, value)
    } catch {}
  },
}

const listeners = new Set<() => void>()
const usePrototypeChoice = () => {
  const [, render] = useState(0)
  useEffect(() => {
    const listener = () => render((n) => n + 1)
    listeners.add(listener)
    return () => void listeners.delete(listener)
  }, [])
  return {
    variant: store.get("variant", "C1"),
    state: store.get("state", "claude") as FakeState,
    set: (key: "variant" | "state", value: string) => {
      store.set(key, value)
      for (const l of listeners) l()
    },
  }
}

// Fake answers settle after a short wait so the loading state shows on each open and Retry.
function useReading(sessionId: string, state: FakeState) {
  if (state === "live") return useAccountUsage(sessionId)
  const [round, setRound] = useState(0)
  const [settled, setSettled] = useState(false)
  useEffect(() => {
    setSettled(false)
    if (state === "loading") return
    const timer = setTimeout(() => setSettled(true), 900)
    return () => clearTimeout(timer)
  }, [state, round])
  const reading: AccountUsageReading = !settled
    ? { kind: "loading" }
    : state === "timeout"
      ? { kind: "failed", failure: { text: "Claude Code did not report the usage in time.", retryable: true } }
      : state === "failed"
        ? {
            kind: "failed",
            failure: {
              text: "Could not read the usage from Claude Code. Check that it is signed in.",
              retryable: true,
            },
          }
        : { kind: "read", text: state === "agy" ? AGY : state === "other" ? OTHER : CLAUDE }
  return { reading, refresh: () => setRound((n) => n + 1) }
}

const capitalizeFirst = (t: string) => t.charAt(0).toUpperCase() + t.slice(1)
// C3: the highest limit of the last answer, kept while the window runs.
let lastRead: { label: string; percent: number; full: string; reset: string | undefined } | null =
  null
const remember = (report: UsageReport) => {
  const top = report.meters.toSorted((a, b) => b.percent - a.percent)[0]
  if (top)
    lastRead = {
      label: capitalizeFirst(top.label.replace(/^Current /, "")),
      percent: top.percent,
      full: top.label,
      reset: top.reset,
    }
  for (const l of listeners) l()
}

const accountReport = (text: string): UsageReport | null => {
  const report = parseUsageReport(text)
  return report && { ...report, meters: report.meters.filter((m) => !m.conversation) }
}

function Answer({
  sessionId,
  reading,
  refresh,
  compact = false,
}: {
  sessionId: string
  reading: AccountUsageReading
  refresh: () => void
  compact?: boolean
}) {
  if (reading.kind === "loading") {
    return (
      <Stack direction="row" gap={2} align="center">
        <Icon name="loader" size={14} />
        <Text size="sm" tone="muted" shimmer>
          Reading the usage…
        </Text>
      </Stack>
    )
  }
  if (reading.kind === "failed") {
    return (
      <ErrorMessage
        message={reading.failure.text}
        {...(reading.failure.retryable && { onRetry: refresh })}
      />
    )
  }
  const report = accountReport(reading.text)
  if (report === null) return <Markdown text={reading.text} sessionId={sessionId} />
  const top = Math.max(...report.meters.map((m) => m.percent))
  if (lastRead?.percent !== top) queueMicrotask(() => remember(report))
  if (compact) return <CompactMeters report={report} sessionId={sessionId} />
  return <UsageReportCard report={report} sessionId={sessionId} />
}

function CompactMeters({ report }: { report: UsageReport; sessionId: string }) {
  return (
    <Stack gap={2}>
      {report.meters.map((meter) => (
        <div key={meter.label} style={{ display: "grid", gap: 4 }}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
            <Text size="sm">{meter.label}</Text>
            <Text size="sm" tone="muted">
              {meter.percent}%
            </Text>
          </div>
          <div
            style={{
              height: 4,
              borderRadius: 999,
              background: "var(--iv-bg-active)",
              overflow: "hidden",
            }}
          >
            <div
              style={{
                width: `${Math.min(100, meter.percent)}%`,
                height: "100%",
                background: usageTone(meter.percent) ?? "var(--iv-accent)",
              }}
            />
          </div>
          {meter.reset !== undefined && (
            <Text size="xs" tone="faint">
              {meter.reset}
            </Text>
          )}
        </div>
      ))}
    </Stack>
  )
}

const harnessName = (harness: string | undefined) =>
  harness === "agy" ? "Antigravity" : harness === "opencode" ? "OpenCode" : "Claude Code"

function Ring({ share }: { share: number }) {
  const size = 12
  const r = 5
  const length = 2 * Math.PI * r
  return (
    <svg width={size} height={size} viewBox="0 0 12 12" aria-hidden="true" style={{ transform: "rotate(-90deg)", flexShrink: 0 }}>
      <circle cx={6} cy={6} r={r} fill="none" stroke="currentColor" strokeOpacity={0.25} strokeWidth={2} />
      <circle cx={6} cy={6} r={r} fill="none" stroke="currentColor" strokeWidth={2} strokeDasharray={length} strokeDashoffset={length * (1 - Math.min(share, 1))} />
    </svg>
  )
}

function ContextLine({ sessionId }: { sessionId: string }) {
  const usage = useUsage(sessionId)
  if (usage === null) return null
  const share = contextShare(usage)
  return (
    <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
      {share === null ? null : <Ring share={share} />}
      {formatUsage(usage)}
    </span>
  )
}

function Popover({
  anchor,
  onClose,
  width,
  children,
}: {
  anchor: HTMLElement | null
  onClose: () => void
  width: number
  children: ReactNode
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [place, setPlace] = useState<{ right: number; bottom: number } | null>(null)
  useLayoutEffect(() => {
    if (!anchor) return
    const r = anchor.getBoundingClientRect()
    setPlace({ right: window.innerWidth - r.right, bottom: window.innerHeight - r.top + 8 })
  }, [anchor])
  useEffect(() => {
    ref.current?.focus()
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose()
    const down = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node) && !anchor?.contains(e.target as Node)) onClose()
    }
    window.addEventListener("keydown", key)
    window.addEventListener("pointerdown", down)
    return () => {
      window.removeEventListener("keydown", key)
      window.removeEventListener("pointerdown", down)
    }
  }, [anchor, onClose])
  if (!place) return null
  return createPortal(
    <div
      ref={ref}
      tabIndex={-1}
      role="dialog"
      aria-label="Account usage"
      style={{
        position: "fixed",
        right: Math.max(8, place.right),
        bottom: place.bottom,
        width,
        maxHeight: "60vh",
        overflow: "auto",
        padding: 12,
        borderRadius: "var(--iv-radius-lg)",
        background: "var(--iv-bg-raised)",
        border: "1px solid var(--iv-border-strong)",
        boxShadow: "var(--iv-shadow-overlay)",
        zIndex: 50,
        outline: "none",
      }}
    >
      {children}
    </div>,
    document.body,
  )
}

const usageTone = (percent: number) =>
  percent >= 80 ? "var(--iv-danger)" : percent >= 60 ? "var(--iv-attention)" : undefined

const statusButtonStyle = {
  display: "flex",
  alignItems: "center",
  gap: 6,
  padding: "2px 6px",
  margin: "-2px -6px",
  border: "none",
  borderRadius: "var(--iv-radius-sm)",
  background: "transparent",
  color: "inherit",
  font: "inherit",
  cursor: "pointer",
} as const

function PopoverBody({
  sessionId,
  state,
  title,
  compact = false,
}: {
  sessionId: string
  state: FakeState
  title: string
  compact?: boolean
}) {
  const { reading, refresh } = useReading(sessionId, state)
  return (
    <Stack gap={2}>
      <Stack direction="row" align="center" gap={1}>
        <div style={{ flex: 1 }}>
          <Text size="sm" weight="medium">
            {title}
          </Text>
        </div>
        <IconButton
          icon="restart"
          label="Read again"
          size="sm"
          variant="ghost"
          onClick={refresh}
          disabled={reading.kind === "loading"}
        />
      </Stack>
      <Answer sessionId={sessionId} reading={reading} refresh={refresh} compact={compact} />
    </Stack>
  )
}


function StatusText({ sessionId }: { sessionId: string }) {
  const usage = useUsage(sessionId)
  if (usage === null) return null
  return (
    <Tooltip content={usageTooltipLines(usage).map((l) => <div key={l}>{l}</div>)}>
      <Text size="xs" tone="muted" as="div">
        <ContextLine sessionId={sessionId} />
      </Text>
    </Tooltip>
  )
}

function Trigger({
  open,
  setOpen,
  children,
  label,
}: {
  open: boolean
  setOpen: (open: boolean) => void
  children: ReactNode
  label?: string
}) {
  return (
    <button
      type="button"
      aria-expanded={open}
      aria-haspopup="dialog"
      aria-label={label}
      onClick={() => setOpen(!open)}
      style={{
        ...statusButtonStyle,
        margin: "-2px -6px -2px 0",
        background: open ? "var(--iv-bg-active)" : "transparent",
      }}
      onMouseEnter={(e) => (e.currentTarget.style.background = "var(--iv-bg-active)")}
      onMouseLeave={(e) => (e.currentTarget.style.background = open ? "var(--iv-bg-active)" : "transparent")}
    >
      <Text size="xs" tone="muted" as="span">
        <span style={{ display: "flex", alignItems: "center", gap: 4 }}>{children}</span>
      </Text>
    </button>
  )
}

function WithPopover({
  sessionId,
  state,
  trigger,
}: {
  sessionId: string
  state: FakeState
  trigger: (open: boolean, setOpen: (open: boolean) => void) => ReactNode
}) {
  const [open, setOpen] = useState(false)
  const anchorRef = useRef<HTMLSpanElement>(null)
  const session = useSession(sessionId)
  return (
    <>
      <span ref={anchorRef} style={{ display: "flex", alignItems: "center", gap: 8 }}>
        {trigger(open, setOpen)}
      </span>
      {open && (
        <Popover anchor={anchorRef.current} onClose={() => setOpen(false)} width={280}>
          <PopoverBody sessionId={sessionId} state={state} title={`${harnessName(session?.harness)} usage`} compact />
        </Popover>
      )}
    </>
  )
}

// C1: the status stays; a labelled "Usage" button sits beside it.
function VariantC1({ sessionId, state }: { sessionId: string; state: FakeState }) {
  return (
    <WithPopover
      sessionId={sessionId}
      state={state}
      trigger={(open, setOpen) => (
        <>
          <StatusText sessionId={sessionId} />
          <Trigger open={open} setOpen={setOpen}>
            <Icon name="clock" size={12} />
            Usage
          </Trigger>
        </>
      )}
    />
  )
}

// C2: the status itself opens the popover, with a chevron that says it opens something.
function VariantC2({ sessionId, state }: { sessionId: string; state: FakeState }) {
  const usage = useUsage(sessionId)
  return (
    <WithPopover
      sessionId={sessionId}
      state={state}
      trigger={(open, setOpen) => (
        <Trigger open={open} setOpen={setOpen} label="Account usage">
          {usage ? <ContextLine sessionId={sessionId} /> : "Usage"}
          <Icon name={open ? "arrow-down" : "chevron-down"} size={12} />
        </Trigger>
      )}
    />
  )
}

// C3: the button shows the fullest limit of the last answer, "Usage" before the first one.
function VariantC3({ sessionId, state }: { sessionId: string; state: FakeState }) {
  usePrototypeChoice()
  return (
    <WithPopover
      sessionId={sessionId}
      state={state}
      trigger={(open, setOpen) => (
        <>
          <StatusText sessionId={sessionId} />
          <Trigger open={open} setOpen={setOpen} label="Account usage">
            <Icon name="clock" size={12} />
            {lastRead ? `${lastRead.label} ${lastRead.percent}%` : "Usage"}
          </Trigger>
        </>
      )}
    />
  )
}

// C4: C3 with the percent alone; the tooltip names the limit.
function VariantC4({ sessionId, state }: { sessionId: string; state: FakeState }) {
  usePrototypeChoice()
  return (
    <WithPopover
      sessionId={sessionId}
      state={state}
      trigger={(open, setOpen) => (
        <>
          <StatusText sessionId={sessionId} />
          <Tooltip
            content={
              lastRead
                ? [`${lastRead.full} · ${lastRead.percent}% used`, lastRead.reset && capitalizeFirst(lastRead.reset)]
                    .filter(Boolean)
                    .map((l) => <div key={l}>{l}</div>)
                : "Account usage"
            }
          >
            <Trigger open={open} setOpen={setOpen} label="Account usage">
              <span
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 4,
                  color: lastRead ? usageTone(lastRead.percent) : undefined,
                }}
              >
                <Icon name="clock" size={12} />
                {lastRead ? `${lastRead.percent}%` : "Usage"}
              </span>
            </Trigger>
          </Tooltip>
        </>
      )}
    />
  )
}

function Switcher() {
  const { variant, state, set } = usePrototypeChoice()
  const at = VARIANTS.findIndex((v) => v.key === variant)
  const cycle = (step: number) =>
    set("variant", VARIANTS[(at + step + VARIANTS.length) % VARIANTS.length]!.key)
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      if (t?.closest("input, textarea, [contenteditable]")) return
      if (e.key === "ArrowLeft") cycle(-1)
      if (e.key === "ArrowRight") cycle(1)
    }
    window.addEventListener("keydown", key)
    return () => window.removeEventListener("keydown", key)
  })
  const pill = {
    border: "none",
    background: "transparent",
    color: "#fff",
    cursor: "pointer",
    font: "inherit",
    padding: "2px 6px",
    borderRadius: 999,
  } as const
  return createPortal(
    <div
      style={{
        position: "fixed",
        left: "50%",
        top: 12,
        transform: "translateX(-50%)",
        display: "flex",
        alignItems: "center",
        gap: 6,
        padding: "6px 10px",
        borderRadius: 999,
        background: "#d6336c",
        color: "#fff",
        font: "12px system-ui",
        boxShadow: "0 4px 16px rgba(0,0,0,0.4)",
        zIndex: 1000,
      }}
    >
      <button type="button" style={pill} onClick={() => cycle(-1)}>
        ←
      </button>
      <strong>
        {VARIANTS[at]?.key} ({VARIANTS[at]?.name})
      </strong>
      <button type="button" style={pill} onClick={() => cycle(1)}>
        →
      </button>
      <span style={{ opacity: 0.6 }}>|</span>
      {STATES.map((s) => (
        <button
          key={s}
          type="button"
          style={{ ...pill, background: s === state ? "rgba(255,255,255,0.3)" : "transparent" }}
          onClick={() => set("state", s)}
        >
          {s}
        </button>
      ))}
    </div>,
    document.body,
  )
}

export function PrototypeAccountUsage({ sessionId }: { sessionId: string }) {
  const { variant, state } = usePrototypeChoice()
  return (
    <>
      {variant === "C1" && <VariantC1 key={state} sessionId={sessionId} state={state} />}
      {variant === "C2" && <VariantC2 key={state} sessionId={sessionId} state={state} />}
      {variant === "C3" && <VariantC3 key={state} sessionId={sessionId} state={state} />}
      {variant === "C4" && <VariantC4 key={state} sessionId={sessionId} state={state} />}
      <Switcher />
    </>
  )
}
