import { useEffect, useRef, useState, type ReactNode } from "react"
import { Icon, type IconName } from "../core/components/icon/icon.tsx"

interface Action {
  readonly title: string
  readonly icon: IconName
}

const COPY: Action = { title: "Copy", icon: "copy" }
// The first exchange has two plugin actions, the second has four: five buttons in all, so "…" appears.
const FEW: ReadonlyArray<Action> = [
  COPY,
  { title: "Pin", icon: "pin" },
  { title: "Quote", icon: "quote" },
]
const MANY: ReadonlyArray<Action> = [
  COPY,
  { title: "Pin", icon: "pin" },
  { title: "Quote", icon: "quote" },
  { title: "Save", icon: "download" },
  { title: "Undo", icon: "undo" },
]
const MAX_BUTTONS = 4

interface RowProps {
  readonly actions: ReadonlyArray<Action>
  readonly role: "user" | "assistant"
}

function useCopied() {
  const [copied, setCopied] = useState<string | null>(null)
  useEffect(() => {
    if (copied === null) return
    const timer = setTimeout(() => setCopied(null), 1200)
    return () => clearTimeout(timer)
  }, [copied])
  return { copied, run: (title: string) => setCopied(title) }
}

function Overflow({
  actions,
  trigger,
  menuClass,
  itemClass,
}: {
  actions: ReadonlyArray<Action>
  trigger: (props: { open: boolean; toggle: () => void }) => ReactNode
  menuClass: string
  itemClass: string
}) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const onDown = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false)
    }
    document.addEventListener("pointerdown", onDown)
    document.addEventListener("keydown", onKey)
    return () => {
      document.removeEventListener("pointerdown", onDown)
      document.removeEventListener("keydown", onKey)
    }
  }, [open])
  return (
    <div ref={root} className="proto-overflow" data-open={open || undefined}>
      {trigger({ open, toggle: () => setOpen(!open) })}
      {open && (
        <div className={menuClass} role="menu">
          {actions.map((action) => (
            <button
              key={action.title}
              type="button"
              role="menuitem"
              className={itemClass}
              onClick={() => setOpen(false)}
            >
              <Icon name={action.icon} size={14} />
              {action.title}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

function split(actions: ReadonlyArray<Action>) {
  return actions.length > MAX_BUTTONS
    ? { shown: actions.slice(0, MAX_BUTTONS), rest: actions.slice(MAX_BUTTONS) }
    : { shown: actions, rest: [] }
}

function Quiet({ actions, role }: RowProps) {
  const { copied, run } = useCopied()
  const { shown, rest } = split(actions)
  return (
    <div className="proto-quiet" data-role={role} role="toolbar" aria-label="Message actions">
      {shown.map((action) => {
        const done = copied === action.title
        return (
          <button
            key={action.title}
            type="button"
            className="proto-quiet__button"
            title={done ? "Copied" : action.title}
            aria-label={action.title}
            data-done={done || undefined}
            onClick={() => run(action.title)}
          >
            <Icon name={done ? "check" : action.icon} size={14} />
          </button>
        )
      })}
      {rest.length > 0 && (
        <Overflow
          actions={rest}
          menuClass="proto-menu"
          itemClass="proto-menu__item"
          trigger={({ open, toggle }) => (
            <button
              type="button"
              className="proto-quiet__button"
              title="More"
              aria-label="More actions"
              aria-expanded={open}
              onClick={toggle}
            >
              <Icon name="ellipsis" size={14} />
            </button>
          )}
        />
      )}
    </div>
  )
}

function Labeled({ actions, role }: RowProps) {
  const { copied, run } = useCopied()
  const { shown, rest } = split(actions)
  return (
    <div className="proto-labeled" data-role={role} role="toolbar" aria-label="Message actions">
      {shown.map((action) => {
        const done = copied === action.title
        return (
          <button
            key={action.title}
            type="button"
            className="proto-labeled__button"
            data-done={done || undefined}
            onClick={() => run(action.title)}
          >
            <Icon name={done ? "check" : action.icon} size={12} />
            {done ? "Copied" : action.title}
          </button>
        )
      })}
      {rest.length > 0 && (
        <Overflow
          actions={rest}
          menuClass="proto-menu"
          itemClass="proto-menu__item"
          trigger={({ open, toggle }) => (
            <button
              type="button"
              className="proto-labeled__button"
              aria-label="More actions"
              aria-expanded={open}
              onClick={toggle}
            >
              <Icon name="ellipsis" size={14} />
            </button>
          )}
        />
      )}
    </div>
  )
}

function Raised({ actions, role }: RowProps) {
  const { copied, run } = useCopied()
  const { shown, rest } = split(actions)
  return (
    <div className="proto-raised" data-role={role} role="toolbar" aria-label="Message actions">
      <div className="proto-raised__group">
        {shown.map((action) => {
          const done = copied === action.title
          return (
            <button
              key={action.title}
              type="button"
              className="proto-raised__button"
              title={done ? "Copied" : action.title}
              aria-label={action.title}
              data-done={done || undefined}
              onClick={() => run(action.title)}
            >
              <Icon name={done ? "check" : action.icon} size={14} />
            </button>
          )
        })}
        {rest.length > 0 && (
          <Overflow
            actions={rest}
            menuClass="proto-menu proto-menu--up"
            itemClass="proto-menu__item"
            trigger={({ open, toggle }) => (
              <button
                type="button"
                className="proto-raised__button"
                title="More"
                aria-label="More actions"
                aria-expanded={open}
                onClick={toggle}
              >
                <Icon name="ellipsis" size={14} />
              </button>
            )}
          />
        )}
      </div>
    </div>
  )
}

export interface Variant {
  readonly name: string
  readonly slug: string
  readonly Row: (props: RowProps) => ReactNode
}

export const VARIANTS: ReadonlyArray<Variant> = [
  { name: "Quiet", slug: "quiet", Row: Quiet },
  { name: "Labeled", slug: "labeled", Row: Labeled },
  { name: "Raised", slug: "raised", Row: Raised },
]

interface Message {
  readonly role: "user" | "assistant"
  readonly actions: ReadonlyArray<Action>
  readonly body: ReactNode
  readonly last?: boolean
}

const MESSAGES: ReadonlyArray<Message> = [
  {
    role: "user",
    actions: FEW,
    body: "The export button on the invoices page does nothing in Safari. Can you find out why?",
  },
  { role: "assistant", actions: FEW, body: null },
  {
    role: "user",
    actions: MANY,
    body: "Fix it, and add a test so it does not come back.",
  },
  { role: "assistant", actions: MANY, body: null, last: true },
]

const ANSWERS: ReadonlyArray<ReactNode> = [
  <>
    <p>
      Safari blocks a download that starts from a promise: <code>exportInvoices()</code> awaits the
      server before it calls <code>a.click()</code>, so the click no longer counts as a user
      gesture.
    </p>
    <p>
      Two ways out: open the file from a link the server answers directly, or build the blob first
      and click on the next frame.
    </p>
  </>,
  <>
    <p>
      Fixed in <code>invoices/export.ts</code>: the button is now a link to{" "}
      <code>/invoices.csv</code>, which the server answers with a <code>Content-Disposition</code>{" "}
      header. The test in <code>export.test.ts</code> checks that header.
    </p>
    <p>All 42 tests pass.</p>
  </>,
]

function Turn({ calls }: { calls: number }) {
  return (
    <div className="proto-turn">
      <Icon name="check" size={12} />
      <span>
        Worked for {calls * 6}s · {calls} tool calls
      </span>
    </div>
  )
}

export function Stage({ variant }: { variant: Variant }) {
  let answer = 0
  return (
    <main className="proto-stage" data-variant={variant.slug}>
      <div className="proto-transcript">
        <div className="proto-column">
          {MESSAGES.map((message, index) => {
            const content = message.role === "assistant" ? ANSWERS[answer++] : message.body
            return (
              <div key={index} className="proto-exchange">
                {message.role === "assistant" && <Turn calls={index === 1 ? 4 : 7} />}
                <article
                  className="proto-message"
                  data-role={message.role}
                  data-last={message.last || undefined}
                >
                  <div className="proto-message__body">{content}</div>
                  <div className="proto-message__actions">
                    <variant.Row actions={message.actions} role={message.role} />
                  </div>
                </article>
              </div>
            )
          })}
        </div>
      </div>
    </main>
  )
}
