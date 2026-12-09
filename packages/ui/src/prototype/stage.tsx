import { useEffect, useRef, useState, type ComponentType, type ReactNode } from "react"
import { Icon } from "../core/components/icon/icon.tsx"
import { StatusMark } from "../core/components/status-mark/status-mark.tsx"

export interface PaletteProps {
  readonly onClose: () => void
  readonly onRun: (title: string) => void
}

export interface Variant {
  readonly name: string
  readonly Palette: ComponentType<PaletteProps>
}

const SESSIONS = [
  { title: "Fix tab drag reorder", status: "working", active: true },
  { title: "Review PR #642: onboarding", status: "waiting" },
  { title: "Command palette and Go to session", status: "idle" },
  { title: "Flaky e2e on macOS runner", status: "failed" },
  { title: "Settings page keyboard nav", status: "idle" },
] as const

export function Stage({ variant }: { variant: Variant }) {
  const [open, setOpen] = useState(true)
  const [toast, setToast] = useState<{ id: number; text: string } | null>(null)
  const composer = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey && event.shiftKey && event.key.toLowerCase() === "p") {
        event.preventDefault()
        setOpen(true)
      }
    }
    document.addEventListener("keydown", onKey)
    return () => document.removeEventListener("keydown", onKey)
  }, [])

  useEffect(() => {
    if (toast === null) return
    const timer = setTimeout(() => setToast(null), 1800)
    return () => clearTimeout(timer)
  }, [toast])

  const close = () => {
    setOpen(false)
    composer.current?.focus()
  }
  const run = (text: string) => {
    close()
    setToast({ id: Date.now(), text })
  }

  const Palette = variant.Palette
  const palette = open ? <Palette onClose={close} onRun={run} /> : null

  return (
    <div className="proto-window">
      <aside className="proto-sidebar">
        <div className="proto-topbar">
          <span className="proto-lights">
            <i />
            <i />
            <i />
          </span>
        </div>
        <div className="proto-project">
          <span className="proto-project-dot" />
          ivin
        </div>
        <ul className="proto-sessions">
          {SESSIONS.map((s) => (
            <li
              key={s.title}
              className="proto-session"
              {...("active" in s && { "data-active": "" })}
            >
              <StatusMark status={s.status} label={s.status} />
              <span className="proto-session-title">{s.title}</span>
            </li>
          ))}
        </ul>
      </aside>
      <main className="proto-card">
        <div className="proto-tabbar">
          <span className="proto-tab" data-active="">
            <StatusMark status="working" label="Working" />
            Fix tab drag reorder
          </span>
          <span className="proto-tab">
            <Icon name="file" size={14} />
            tab-strip.tsx
          </span>
        </div>
        <div className="proto-transcript">
          <Bubble>The tab jumps back to its old place when I drop it after the last tab.</Bubble>
          <p className="proto-prose">
            The drop index is computed against the tabs before the dragged one is removed, so
            dropping past the end lands one slot short. I'll clamp it in <code>moveTab</code> and
            add a test for the last slot.
          </p>
          <div className="proto-step-line">
            <Icon name="pencil" size={14} /> Edited <code>tab-strip.tsx</code>
            <span className="proto-faint">+12 −3</span>
          </div>
        </div>
        <div className="proto-composer-wrap">
          <div className="proto-composer-anchor">
            <div className="proto-composer">
              <textarea
                ref={composer}
                className="proto-composer-field"
                placeholder="Ask the agent, paste an image, /skills, @files"
                rows={2}
              />
              <div className="proto-composer-foot">
                <span className="proto-run-options">Opus 5.5 · High · Manual</span>
                <span className="proto-send">
                  <Icon name="arrow-up" size={14} />
                </span>
              </div>
            </div>
          </div>
          <div className="proto-hint">
            <kbd>⇧⌘P</kbd> opens the palette
          </div>
        </div>
      </main>
      {palette}
      {toast === null ? null : (
        <div key={toast.id} className="proto-toast" role="status">
          <Icon name="circle-check" size={14} />
          {toast.text}
        </div>
      )}
    </div>
  )
}

function Bubble({ children }: { children: ReactNode }) {
  return <div className="proto-bubble">{children}</div>
}
