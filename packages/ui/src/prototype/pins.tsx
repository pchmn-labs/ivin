import { createContext, useContext, useMemo, useRef, useState, type ReactNode } from "react"
import caretDown from "@phosphor-icons/core/assets/regular/caret-down.svg?raw"
import caretUp from "@phosphor-icons/core/assets/regular/caret-up.svg?raw"
import check from "@phosphor-icons/core/assets/regular/check.svg?raw"
import copy from "@phosphor-icons/core/assets/regular/copy.svg?raw"
import gitDiff from "@phosphor-icons/core/assets/regular/git-diff.svg?raw"
import listBullets from "@phosphor-icons/core/assets/regular/list-bullets.svg?raw"
import pushPin from "@phosphor-icons/core/assets/regular/push-pin.svg?raw"
import pushPinFill from "@phosphor-icons/core/assets/fill/push-pin-fill.svg?raw"
import pushPinSlash from "@phosphor-icons/core/assets/regular/push-pin-slash.svg?raw"
import terminal from "@phosphor-icons/core/assets/regular/terminal.svg?raw"
import x from "@phosphor-icons/core/assets/regular/x.svg?raw"
import { MESSAGES, messageOf, messageText, turnOf } from "./content.ts"

export const ICONS = {
  caretDown,
  caretUp,
  check,
  copy,
  gitDiff,
  listBullets,
  pushPin,
  pushPinFill,
  pushPinSlash,
  terminal,
  x,
}

export function Glyph({ icon, size = 14 }: { icon: keyof typeof ICONS; size?: number }) {
  return (
    <span
      className="proto-icon"
      style={{ width: size, height: size }}
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: ICONS[icon] }}
    />
  )
}

export interface Pin {
  readonly id: string
  readonly messageId: string
  // Offsets in the message's text without backticks; null pins the whole message.
  readonly range: { readonly start: number; readonly end: number } | null
  readonly quote: string
}

interface PinsApi {
  readonly pins: ReadonlyArray<Pin>
  readonly flash: string | null
  readonly add: (pin: Omit<Pin, "id">) => void
  readonly remove: (id: string) => void
  readonly toggleMessage: (messageId: string) => void
  readonly jump: (pin: Pin) => void
}

const Context = createContext<PinsApi | null>(null)

export const usePins = () => useContext(Context)!

const order = (pin: Pin) =>
  MESSAGES.findIndex((m) => m.id === pin.messageId) * 100_000 + (pin.range?.start ?? -1)

function seed(messageId: string, quote: string | null): Pin {
  const text = messageText(messageOf(messageId))
  if (quote === null) return { id: crypto.randomUUID(), messageId, range: null, quote: text }
  const start = text.indexOf(quote)
  return { id: crypto.randomUUID(), messageId, range: { start, end: start + quote.length }, quote }
}

const SEEDS: ReadonlyArray<Pin> = [
  seed(
    "t1-a",
    "Decision: switch exportInvoices to Upload from @aws-sdk/lib-storage, with partSize at 16 MB and queueSize at 4.",
  ),
  seed("t2-a", "pnpm export:invoices --env staging --date 2026-12-07"),
  seed("t5-a", null),
]

const FLASH_MS = 1100

const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches

export function PinsProvider({ children }: { children: ReactNode }) {
  const [pins, setPins] = useState<ReadonlyArray<Pin>>(SEEDS)
  const [flash, setFlash] = useState<string | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)

  const api = useMemo<PinsApi>(() => {
    const sorted = [...pins].sort((a, b) => order(a) - order(b))
    return {
      pins: sorted,
      flash,
      add: (pin) => setPins((all) => [...all, { ...pin, id: crypto.randomUUID() }]),
      remove: (id) => setPins((all) => all.filter((pin) => pin.id !== id)),
      toggleMessage: (messageId) =>
        setPins((all) =>
          all.some((pin) => pin.messageId === messageId && !pin.range)
            ? all.filter((pin) => !(pin.messageId === messageId && !pin.range))
            : [...all, seed(messageId, null)],
        ),
      jump: (pin) => {
        const target = pin.range
          ? document.querySelector(`mark[data-pin="${pin.id}"]`)
          : document.querySelector(`[data-msg="${pin.messageId}"]`)
        if (!target) return
        const scroller = target.closest(".proto-scroller")
        clearTimeout(timer.current)
        setFlash(null)
        const show = () => {
          setFlash(pin.id)
          timer.current = setTimeout(() => setFlash(null), FLASH_MS)
        }
        // The flash waits for the scroll to settle, so the eye lands on the pin before it lights.
        let moved = false
        let done = false
        const settle = () => {
          if (done) return
          done = true
          timer.current = setTimeout(show, 80)
        }
        scroller?.addEventListener("scroll", () => (moved = true), { once: true })
        scroller?.addEventListener("scrollend", settle, { once: true })
        target.scrollIntoView({ block: "center", behavior: reducedMotion() ? "auto" : "smooth" })
        setTimeout(() => {
          if (!moved) settle()
        }, 100)
        setTimeout(settle, 1200)
      },
    }
  }, [pins, flash])

  return <Context value={api}>{children}</Context>
}

export const pinLabel = (pin: Pin) => {
  const turn = turnOf(pin.messageId)
  const who = turn.user.id === pin.messageId ? "You" : "Agent"
  return `${who} · Turn ${turn.index + 1}${pin.range ? "" : " · whole message"}`
}

export function PinList({ onPick }: { onPick: () => void }) {
  const { pins, jump, remove } = usePins()
  if (pins.length === 0)
    return (
      <p className="proto-pinlist__empty">
        No pins yet. Pin a message from the row under it, or select text and choose Pin selection.
      </p>
    )
  return (
    <ul className="proto-pinlist">
      {pins.map((pin) => (
        <li key={pin.id} className="proto-pinlist__row">
          <button
            type="button"
            className="proto-pinlist__main"
            onClick={() => {
              jump(pin)
              onPick()
            }}
          >
            <span className="proto-pinlist__meta">{pinLabel(pin)}</span>
            <span className="proto-pinlist__quote" data-whole={pin.range ? undefined : ""}>
              {pin.quote}
            </span>
          </button>
          <button
            type="button"
            className="proto-ghost proto-pinlist__remove"
            title="Unpin"
            aria-label="Unpin"
            onClick={() => remove(pin.id)}
          >
            <Glyph icon="x" size={12} />
          </button>
        </li>
      ))}
    </ul>
  )
}
