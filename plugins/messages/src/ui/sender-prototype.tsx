// PROTOTYPE for #927, throwaway: lives only on branch prototype/927-message-sender.
// Three variants of a user message's sender; a bar at the bottom switches the variant and the sender.
import { useEffect, useState, type CSSProperties } from "react"
// @ts-expect-error The prototype needs react-dom, which the root tsconfig does not type for plugins.
// oxlint-disable-next-line no-restricted-imports
import { createPortal } from "react-dom"
import {
  Block,
  Icon,
  MessageImages,
  MessageText,
  Stack,
  Text,
  useOpenTab,
  useSessions,
} from "@ivin/plugin-api/ui"
import type { MessageItem, MessageSender } from "@ivin/plugin-api/ui"

const VARIANTS = [
  { key: "A", name: "Caption above the bubble" },
  { key: "B", name: "Chip inside a dimmer bubble" },
  { key: "C", name: "Incoming card on the left" },
] as const
const SENDERS = ["session", "plugin", "miniApp", "none"] as const
type Variant = (typeof VARIANTS)[number]["key"]
type SenderKind = (typeof SENDERS)[number]

const STORAGE_KEY = "ivin-prototype-927"

interface State {
  readonly variant: Variant
  readonly sender: SenderKind
}

const read = (): State => {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null") as State | null
    if (stored !== null) return stored
  } catch {}
  return { variant: "A", sender: "session" }
}

const listeners = new Set<(state: State) => void>()
let current = read()
const setState = (next: State) => {
  current = next
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
  } catch {}
  for (const listener of listeners) listener(next)
}

const usePrototype = () => {
  const [state, set] = useState(current)
  useEffect(() => {
    listeners.add(set)
    return () => void listeners.delete(set)
  }, [])
  return state
}

const fakeSender = (kind: SenderKind, sessionId: string | undefined): MessageSender | undefined =>
  kind === "session"
    ? {
        _tag: "session",
        sessionId: sessionId ?? "s-1",
        title: "Refactor the tab bar drag and drop",
      }
    : kind === "plugin"
      ? { _tag: "plugin", pluginId: "review-bot" }
      : kind === "miniApp"
        ? { _tag: "miniApp", name: "Deploy board" }
        : undefined

const iconOf = (sender: MessageSender) =>
  sender._tag === "session" ? "robot" : sender._tag === "plugin" ? "puzzle-piece" : "app-window"

const nameOf = (sender: MessageSender, liveTitle: string | undefined) =>
  sender._tag === "session"
    ? liveTitle || sender.title
    : sender._tag === "plugin"
      ? sender.pluginId
      : sender.name

const kindOf = (sender: MessageSender) =>
  sender._tag === "session" ? "session" : sender._tag === "plugin" ? "plugin" : "mini-app"

function SenderName({
  sender,
  liveTitle,
}: {
  sender: MessageSender
  liveTitle: string | undefined
}) {
  const openTab = useOpenTab()
  const name = nameOf(sender, liveTitle)
  if (sender._tag !== "session") return <>{name}</>
  return (
    <button
      type="button"
      onClick={() => openTab(sender.sessionId)}
      title="Open this session"
      style={{
        all: "unset",
        cursor: "pointer",
        textDecoration: "underline",
        textDecorationColor: "color-mix(in srgb, currentColor 40%, transparent)",
        textUnderlineOffset: 2,
        overflow: "hidden",
        textOverflow: "ellipsis",
        whiteSpace: "nowrap",
        minWidth: 0,
      }}
    >
      {name}
    </button>
  )
}

function Body({ item, sessionId }: { item: MessageItem; sessionId: string }) {
  return (
    <>
      <MessageImages sessionId={sessionId} images={item.images} />
      <MessageText sessionId={sessionId} itemId={item.id} text={item.text} images={item.images} />
    </>
  )
}

function VariantA(props: VariantProps) {
  const { sender, liveTitle, item, sessionId } = props
  return (
    <Stack gap={1} align="end">
      <Text as="div" size="xs" tone="faint">
        <Stack direction="row" gap={1} align="center">
          <Icon name={iconOf(sender)} size={12} />
          <span>From {kindOf(sender)}</span>
          <Text size="xs" tone="muted">
            <SenderName sender={sender} liveTitle={liveTitle} />
          </Text>
        </Stack>
      </Text>
      <Block tone="bubble">
        <Body item={item} sessionId={sessionId} />
      </Block>
    </Stack>
  )
}

const chip: CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  gap: 4,
  maxWidth: "100%",
  padding: "1px 8px 1px 6px",
  marginBottom: 6,
  borderRadius: 999,
  border: "1px solid var(--iv-border)",
  background: "var(--iv-bg)",
  fontSize: 12,
  color: "var(--iv-text-muted)",
}

function VariantB(props: VariantProps) {
  const { sender, liveTitle, item, sessionId } = props
  return (
    <div
      className="iv-block iv-block--bubble"
      style={{
        background: "color-mix(in srgb, var(--iv-bubble) 45%, transparent)",
        border: "1px dashed var(--iv-border)",
      }}
    >
      <span style={chip}>
        <Icon name={iconOf(sender)} size={12} />
        <SenderName sender={sender} liveTitle={liveTitle} />
      </span>
      <Body item={item} sessionId={sessionId} />
    </div>
  )
}

function VariantC(props: VariantProps) {
  const { sender, liveTitle, item, sessionId } = props
  return (
    <div
      style={{
        alignSelf: "stretch",
        width: "100%",
        borderLeft: "2px solid var(--iv-accent)",
        paddingLeft: 12,
        paddingBlock: 2,
      }}
    >
      <Stack gap={1}>
        <Text as="div" size="sm" tone="muted">
          <Stack direction="row" gap={1} align="center">
            <Icon name={iconOf(sender)} size={14} />
            <Text size="sm" weight="medium">
              <SenderName sender={sender} liveTitle={liveTitle} />
            </Text>
            <Text size="sm" tone="faint">
              {sender._tag === "session"
                ? "wrote to this agent"
                : `(${kindOf(sender)}) wrote to this agent`}
            </Text>
          </Stack>
        </Text>
        <Body item={item} sessionId={sessionId} />
      </Stack>
    </div>
  )
}

interface VariantProps {
  readonly sender: MessageSender
  readonly liveTitle: string | undefined
  readonly item: MessageItem
  readonly sessionId: string
}

export function SenderPrototype({ item, sessionId }: { item: MessageItem; sessionId: string }) {
  const state = usePrototype()
  const sessions = useSessions()
  const other = sessions.find((s) => s.id !== sessionId)
  const sender = item.sender ?? fakeSender(state.sender, other?.id)
  if (sender === undefined) {
    return (
      <Block tone="bubble">
        <Body item={item} sessionId={sessionId} />
      </Block>
    )
  }
  const liveTitle =
    sender._tag === "session" ? sessions.find((s) => s.id === sender.sessionId)?.title : undefined
  const props = { sender, liveTitle, item, sessionId }
  return state.variant === "A" ? (
    <VariantA {...props} />
  ) : state.variant === "B" ? (
    <VariantB {...props} />
  ) : (
    <VariantC {...props} />
  )
}

const cycle = <T,>(list: readonly T[], value: T, step: number) =>
  list[(list.indexOf(value) + step + list.length) % list.length]!

let switcherOwner: symbol | null = null

// Mounted by every user message; only the first one draws the bar, in a portal so the transcript's containment cannot clip it.
export function SenderPrototypeSwitcher() {
  const [me] = useState(() => Symbol())
  const [owns, setOwns] = useState(false)
  useEffect(() => {
    if (switcherOwner === null) {
      switcherOwner = me
      setOwns(true)
    }
    return () => {
      if (switcherOwner === me) switcherOwner = null
    }
  }, [me])
  return owns ? createPortal(<SwitcherBar />, document.body) : null
}

function SwitcherBar() {
  const state = usePrototype()
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      if (target?.closest("input, textarea, [contenteditable]")) return
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        const variant = cycle(
          VARIANTS.map((v) => v.key),
          current.variant,
          event.key === "ArrowLeft" ? -1 : 1,
        )
        setState({ ...current, variant })
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [])
  const variant = VARIANTS.find((v) => v.key === state.variant)!
  const button: CSSProperties = {
    all: "unset",
    cursor: "pointer",
    padding: "2px 8px",
    borderRadius: 999,
  }
  return (
    <div
      className="proto-switcher"
      style={{
        position: "fixed",
        left: "50%",
        bottom: 12,
        transform: "translateX(-50%)",
        zIndex: 9999,
        display: "flex",
        gap: 8,
        alignItems: "center",
        padding: "6px 10px",
        borderRadius: 999,
        background: "#111",
        color: "#fff",
        font: "12px system-ui",
        boxShadow: "0 4px 16px rgba(0,0,0,.35)",
      }}
    >
      <button
        type="button"
        style={button}
        onClick={() =>
          setState({
            ...state,
            variant: cycle(
              VARIANTS.map((v) => v.key),
              state.variant,
              -1,
            ),
          })
        }
      >
        ←
      </button>
      <span className="proto-switcher__label">
        {variant.key} ({variant.name})
      </span>
      <button
        type="button"
        style={button}
        onClick={() =>
          setState({
            ...state,
            variant: cycle(
              VARIANTS.map((v) => v.key),
              state.variant,
              1,
            ),
          })
        }
      >
        →
      </button>
      <span style={{ opacity: 0.4 }}>|</span>
      <button
        type="button"
        className="proto-switcher__sender"
        style={{ ...button, background: "#333" }}
        onClick={() => setState({ ...state, sender: cycle(SENDERS, state.sender, 1) })}
      >
        sender: {state.sender}
      </button>
    </div>
  )
}
