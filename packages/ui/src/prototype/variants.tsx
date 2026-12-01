import {
  type ComponentType,
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from "react"
import type { IconName, Tone } from "@ivin/plugin-api/ui"
import { Icon } from "../core/components/icon/icon.tsx"
import { KeyHints } from "../core/components/key-hints/key-hints.tsx"
import "../core/components/completion-sheet/completion-sheet.css"
import "../core/theme/tones.css"

type Status = "open" | "closed" | "merged"

interface Ref {
  readonly number: number
  readonly kind: "issue" | "pr"
  readonly state: Status
  readonly title: string
  readonly updated: string
}

const REFS: ReadonlyArray<Ref> = [
  {
    number: 492,
    kind: "issue",
    state: "open",
    title:
      "Suggest the project's GitHub issues and pull requests when the user types # in the composer",
    updated: "now",
  },
  {
    number: 491,
    kind: "pr",
    state: "open",
    title: "Show #123 in a message as a chip that previews the GitHub issue or pull request",
    updated: "12m",
  },
  {
    number: 489,
    kind: "pr",
    state: "merged",
    title: "Show the dashed bar while dragging to pick rows",
    updated: "1h",
  },
  {
    number: 488,
    kind: "pr",
    state: "merged",
    title: "Align the first project icon's left margin with its vertical margin",
    updated: "2h",
  },
  {
    number: 490,
    kind: "issue",
    state: "open",
    title: "Show #123 in a message as a chip that previews the GitHub issue or pull request",
    updated: "3h",
  },
  {
    number: 487,
    kind: "pr",
    state: "merged",
    title: "Add an All changes tab where the user comments on diff lines",
    updated: "5h",
  },
  {
    number: 486,
    kind: "issue",
    state: "open",
    title:
      "Comment on diff lines of All changes from the keyboard, with commands the user can rebind",
    updated: "6h",
  },
  {
    number: 483,
    kind: "pr",
    state: "merged",
    title: "Offer the committed diff when a file's uncommitted diff is empty",
    updated: "1d",
  },
  {
    number: 481,
    kind: "pr",
    state: "closed",
    title: "Try a second scroll container for the transcript",
    updated: "1d",
  },
  {
    number: 478,
    kind: "issue",
    state: "closed",
    title: "The composer loses its caret after a paste of a long text",
    updated: "2d",
  },
  {
    number: 469,
    kind: "issue",
    state: "open",
    title:
      "Let the user change a project's icon: pick its creature and hue, or use an image of their own",
    updated: "3d",
  },
  {
    number: 464,
    kind: "issue",
    state: "closed",
    title: "Keep the TypeScript help working after the window reloads",
    updated: "4d",
  },
  {
    number: 455,
    kind: "pr",
    state: "closed",
    title: "Draw the file tree with a canvas",
    updated: "6d",
  },
  {
    number: 451,
    kind: "issue",
    state: "open",
    title: "Crash when a session's worktree is deleted while its tab is open",
    updated: "1w",
  },
]

const STATUSES: ReadonlyArray<{ id: Status; label: string }> = [
  { id: "open", label: "Open" },
  { id: "closed", label: "Closed" },
  { id: "merged", label: "Merged" },
]

const LOOK: Record<Status, { issue: IconName; pr: IconName; tone: Tone }> = {
  open: { issue: "issue-open", pr: "git-pull-request", tone: "hue-0" },
  merged: { issue: "git-merge", pr: "git-merge", tone: "hue-3" },
  closed: { issue: "circle-check", pr: "git-pull-request-closed", tone: "hue-4" },
}

function StateIcon({ reference }: { reference: Ref }) {
  const look = LOOK[reference.state]
  const name = reference.kind === "issue" ? look.issue : look.pr
  return (
    <span
      className="pt-state"
      data-tone={reference.kind === "issue" && reference.state === "closed" ? "hue-3" : look.tone}
      aria-hidden
    >
      <Icon name={name} size={14} />
    </span>
  )
}

const kindLabel = (reference: Ref) => (reference.kind === "issue" ? "Issue" : "PR")

const HINTS = [
  { key: "↑↓", label: "Move" },
  { key: "↵ Tab", label: "Pick" },
  { key: "Esc", label: "Close" },
]

function RefNumber({ value, query }: { value: number; query: string }) {
  const text = String(value)
  const digits = /^\d+$/.test(query) && text.startsWith(query) ? query.length : 0
  return (
    <span className="pt-number">
      <span className="iv-completion-sheet__trigger">#</span>
      <mark className="iv-completion-sheet__match">{text.slice(0, digits)}</mark>
      {text.slice(digits)}
    </span>
  )
}

const matches = (reference: Ref, query: string) =>
  query === "" ||
  (/^\d+$/.test(query)
    ? String(reference.number).startsWith(query)
    : reference.title.toLowerCase().includes(query.toLowerCase()))

interface SheetProps {
  readonly items: ReadonlyArray<Ref>
  readonly all: ReadonlyArray<Ref>
  readonly query: string
  readonly active: number
  readonly selected: ReadonlyArray<Status>
  readonly onToggle: (status: Status) => void
  readonly onHover: (index: number) => void
  readonly onPick: (reference: Ref) => void
}

function Empty({ query, selected }: { query: string; selected: ReadonlyArray<Status> }) {
  return (
    <div className="iv-completion-sheet__message pt-message">
      {selected.length === 0
        ? "Turn on a status to list issues and pull requests."
        : `No issue or pull request matches “#${query}”. Enter sends the message as typed.`}
    </div>
  )
}

function Toggle({
  status,
  on,
  count,
  onToggle,
  className,
  hint,
}: {
  status: { id: Status; label: string }
  on: boolean
  count?: number
  onToggle: (status: Status) => void
  className: string
  hint?: string
}) {
  return (
    <button
      type="button"
      className={className}
      aria-pressed={on}
      onClick={() => onToggle(status.id)}
    >
      {on && <Icon name="check" size={12} />}
      {status.label}
      {count !== undefined && <span className="pt-count">{count}</span>}
      {hint !== undefined && <kbd className="pt-kbd">{hint}</kbd>}
    </button>
  )
}

// 1. Head: the toggles sit in the existing head; one dense line per item.
function HeadSheet({ items, all, query, active, selected, onToggle, onHover, onPick }: SheetProps) {
  return (
    <>
      <div className="iv-completion-sheet__head">
        <span className="h-left">
          <span>Issues and pull requests</span>
          <span className="h-toggles" role="group" aria-label="Statuses">
            {STATUSES.map((status) => (
              <Toggle
                key={status.id}
                status={status}
                on={selected.includes(status.id)}
                count={all.filter((r) => r.state === status.id && matches(r, query)).length}
                onToggle={onToggle}
                className="h-toggle"
              />
            ))}
          </span>
        </span>
        <KeyHints hints={HINTS} />
      </div>
      {items.length === 0 ? (
        <Empty query={query} selected={selected} />
      ) : (
        <div className="iv-completion-sheet__list pt-list-compact" role="listbox">
          {items.map((reference, index) => (
            <div
              key={`${reference.kind}${reference.number}`}
              role="option"
              aria-selected={index === active}
              data-compact
              className="iv-completion-sheet__option"
              onMouseMove={() => onHover(index)}
              onClick={() => onPick(reference)}
            >
              <span className="iv-completion-sheet__line">
                <StateIcon reference={reference} />
                <RefNumber value={reference.number} query={query} />
                <span className="h-title">{reference.title}</span>
                <span className="h-kind">{kindLabel(reference)}</span>
              </span>
            </div>
          ))}
        </div>
      )}
    </>
  )
}

// 2. Strip: a row of chips with counts under the head; two lines per item, as `/` shows.
function StripSheet({
  items,
  all,
  query,
  active,
  selected,
  onToggle,
  onHover,
  onPick,
}: SheetProps) {
  return (
    <>
      <div className="iv-completion-sheet__head">
        <span>Issues and pull requests</span>
        <KeyHints hints={HINTS} />
      </div>
      <div className="s-strip" role="group" aria-label="Statuses">
        {STATUSES.map((status) => (
          <Toggle
            key={status.id}
            status={status}
            on={selected.includes(status.id)}
            count={all.filter((r) => r.state === status.id && matches(r, query)).length}
            onToggle={onToggle}
            className="s-chip"
          />
        ))}
      </div>
      {items.length === 0 ? (
        <Empty query={query} selected={selected} />
      ) : (
        <div className="iv-completion-sheet__list" role="listbox">
          {items.map((reference, index) => (
            <div
              key={`${reference.kind}${reference.number}`}
              role="option"
              aria-selected={index === active}
              className="iv-completion-sheet__option"
              onMouseMove={() => onHover(index)}
              onClick={() => onPick(reference)}
            >
              <span className="iv-completion-sheet__line">
                <StateIcon reference={reference} />
                <RefNumber value={reference.number} query={query} />
                <span className="s-updated">{reference.updated}</span>
                <span className="iv-completion-sheet__tag">
                  {STATUSES.find((s) => s.id === reference.state)!.label} {kindLabel(reference)}
                </span>
              </span>
              <span className="iv-completion-sheet__description s-title">{reference.title}</span>
            </div>
          ))}
        </div>
      )}
    </>
  )
}

// 3. Grouped: statuses toggle from the keyboard while typing; items group under each status.
function GroupedSheet({ items, query, active, selected, onToggle, onHover, onPick }: SheetProps) {
  const groups = STATUSES.filter((status) => selected.includes(status.id)).map((status) => ({
    status,
    rows: items.filter((r) => r.state === status.id),
  }))
  return (
    <>
      <div className="iv-completion-sheet__head">
        <span>Issues and pull requests</span>
        <span className="g-toggles" role="group" aria-label="Statuses">
          {STATUSES.map((status, index) => (
            <Toggle
              key={status.id}
              status={status}
              on={selected.includes(status.id)}
              onToggle={onToggle}
              className="g-toggle"
              hint={`⌥${index + 1}`}
            />
          ))}
        </span>
      </div>
      {items.length === 0 ? (
        <Empty query={query} selected={selected} />
      ) : (
        <div className="iv-completion-sheet__list pt-list-grouped" role="listbox">
          {groups
            .filter((group) => group.rows.length > 0)
            .map((group) => (
              <div key={group.status.id} role="group" aria-label={group.status.label}>
                <div className="g-caption">
                  {group.status.label}
                  <span className="pt-count">{group.rows.length}</span>
                </div>
                {group.rows.map((reference) => {
                  const index = items.indexOf(reference)
                  return (
                    <div
                      key={`${reference.kind}${reference.number}`}
                      role="option"
                      aria-selected={index === active}
                      data-compact
                      className="iv-completion-sheet__option"
                      onMouseMove={() => onHover(index)}
                      onClick={() => onPick(reference)}
                    >
                      <span className="iv-completion-sheet__line">
                        <StateIcon reference={reference} />
                        <RefNumber value={reference.number} query={query} />
                        <span className="h-title">{reference.title}</span>
                        <span className="h-kind">{kindLabel(reference)}</span>
                      </span>
                    </div>
                  )
                })}
              </div>
            ))}
        </div>
      )}
      <div className="iv-completion-sheet__footer g-footer">
        <KeyHints hints={HINTS} />
      </div>
    </>
  )
}

const PROMPT = "Same crash as "

function Scene({
  Sheet,
  grouped = false,
}: {
  Sheet: ComponentType<SheetProps>
  grouped?: boolean
}) {
  const [text, setText] = useState(`${PROMPT}#`)
  const [selected, setSelected] = useState<ReadonlyArray<Status>>(["open"])
  const [active, setActive] = useState(0)
  const [dismissed, setDismissed] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const el = input.current
    el?.focus()
    el?.setSelectionRange(text.length, text.length)
  }, [])

  const word = /(?:^|\s)#(\S*)$/.exec(text)
  const query = word?.[1] ?? ""
  const open = word !== null && !dismissed
  const visible = REFS.filter((r) => selected.includes(r.state) && matches(r, query))
  const items = grouped ? STATUSES.flatMap((s) => visible.filter((r) => r.state === s.id)) : visible
  const highlighted = Math.min(active, items.length - 1)

  const toggle = (status: Status) => {
    setSelected((current) =>
      current.includes(status) ? current.filter((s) => s !== status) : [...current, status],
    )
    setActive(0)
  }
  const pick = (reference: Ref) => {
    setText((current) => current.replace(/#\S*$/, `#${reference.number} `))
    setActive(0)
    input.current?.focus()
  }
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (grouped && event.altKey && /^Digit[123]$/.test(event.code)) {
      event.preventDefault()
      toggle(STATUSES[Number.parseInt(event.code.slice(5), 10) - 1]!.id)
      return
    }
    if (!open) return
    if (event.key === "Escape") return setDismissed(true)
    const current = items[highlighted]
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault()
      const step = event.key === "ArrowDown" ? 1 : -1
      setActive(Math.max(0, Math.min(items.length - 1, highlighted + step)))
    } else if ((event.key === "Enter" || event.key === "Tab") && current) {
      event.preventDefault()
      pick(current)
    }
  }

  return (
    <div className="pt-window">
      <div className="pt-chat">
        <div className="pt-turn">You · 2 min ago</div>
        <div className="pt-bubble">
          The app crashes when I close a session whose worktree was removed.
        </div>
        <div className="pt-answer">
          <p>
            The tab still holds the session after its worktree is deleted, so the file view asks the
            server for a folder that no longer exists and the error is not caught.
          </p>
          <p>I can make the tab close itself when its worktree goes away. Want me to?</p>
        </div>
        <div className="pt-dock">
          <div className="pt-field" data-completion={open || undefined}>
            {open && (
              <div className="iv-completion-sheet" onMouseDown={(event) => event.preventDefault()}>
                <Sheet
                  items={items}
                  all={REFS}
                  query={query}
                  active={highlighted}
                  selected={selected}
                  onToggle={toggle}
                  onHover={setActive}
                  onPick={pick}
                />
              </div>
            )}
            <input
              ref={input}
              className="pt-input"
              aria-label="Message"
              value={text}
              onChange={(event) => {
                setText(event.target.value)
                setDismissed(false)
                setActive(0)
              }}
              onKeyDown={onKeyDown}
            />
            <div className="pt-status">
              <span>Opus 5.5 · High</span>
              <span className="pt-send">
                <Icon name="arrow-up" size={14} />
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

// 4. Head rows under the Strip's row of chips.
function HeadStripSheet({
  items,
  all,
  query,
  active,
  selected,
  onToggle,
  onHover,
  onPick,
}: SheetProps) {
  return (
    <>
      <div className="iv-completion-sheet__head">
        <span>Issues and pull requests</span>
        <KeyHints hints={HINTS} />
      </div>
      <div className="s-strip" role="group" aria-label="Statuses">
        {STATUSES.map((status) => (
          <Toggle
            key={status.id}
            status={status}
            on={selected.includes(status.id)}
            count={all.filter((r) => r.state === status.id && matches(r, query)).length}
            onToggle={onToggle}
            className="s-chip"
          />
        ))}
      </div>
      {items.length === 0 ? (
        <Empty query={query} selected={selected} />
      ) : (
        <div className="iv-completion-sheet__list pt-list-compact" role="listbox">
          {items.map((reference, index) => (
            <div
              key={`${reference.kind}${reference.number}`}
              role="option"
              aria-selected={index === active}
              data-compact
              className="iv-completion-sheet__option"
              onMouseMove={() => onHover(index)}
              onClick={() => onPick(reference)}
            >
              <span className="iv-completion-sheet__line">
                <StateIcon reference={reference} />
                <RefNumber value={reference.number} query={query} />
                <span className="h-title">{reference.title}</span>
                <span className="h-kind">{kindLabel(reference)}</span>
              </span>
            </div>
          ))}
        </div>
      )}
    </>
  )
}

export const VARIANTS: ReadonlyArray<{ name: string; render: () => ReactNode }> = [
  { name: "Head", render: () => <Scene Sheet={HeadSheet} /> },
  { name: "Strip", render: () => <Scene Sheet={StripSheet} /> },
  { name: "Grouped", render: () => <Scene Sheet={GroupedSheet} grouped /> },
  { name: "Head + Strip", render: () => <Scene Sheet={HeadStripSheet} /> },
]
