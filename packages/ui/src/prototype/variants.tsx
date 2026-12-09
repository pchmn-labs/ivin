import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react"
import { Icon } from "../core/components/icon/icon.tsx"
import { KeyHints } from "../core/components/key-hints/key-hints.tsx"
import {
  COMMANDS,
  fuzzy,
  GROUP_ORDER,
  RECENT_IDS,
  type Choice,
  type PaletteCommand,
} from "./data.ts"
import type { PaletteProps, Variant } from "./stage.tsx"

type Line =
  | {
      readonly kind: "caption"
      readonly key: string
      readonly label: string
      readonly note?: string
    }
  | {
      readonly kind: "command"
      readonly key: string
      readonly command: PaletteCommand
      readonly indices: ReadonlyArray<number>
    }
  | {
      readonly kind: "choice"
      readonly key: string
      readonly command: PaletteCommand
      readonly choice: Choice
      readonly indices: ReadonlyArray<number>
    }

type Selectable = Exclude<Line, { kind: "caption" }>

const SESSION = "Fix tab drag reorder"

function commandLines(query: string): Array<Line> {
  if (query.trim() !== "")
    return fuzzy(COMMANDS, query, (c) => c.title).map(({ item, indices }) => ({
      kind: "command",
      key: item.id,
      command: item,
      indices,
    }))
  const lines: Array<Line> = [{ kind: "caption", key: "c:recent", label: "Recently used" }]
  for (const id of RECENT_IDS) {
    const command = COMMANDS.find((c) => c.id === id)!
    lines.push({ kind: "command", key: `recent:${id}`, command, indices: [] })
  }
  for (const group of GROUP_ORDER) {
    lines.push({
      kind: "caption",
      key: `c:${group}`,
      label: group,
      ...(group === "Composer" && { note: "where the focus was" }),
    })
    for (const command of COMMANDS.filter((c) => c.group === group))
      lines.push({ kind: "command", key: command.id, command, indices: [] })
  }
  return lines
}

function choiceLines(command: PaletteCommand, query: string, prefix = ""): Array<Line> {
  return fuzzy(command.choices?.items ?? [], query, (c) => c.label).map(({ item, indices }) => ({
    kind: "choice",
    key: `${prefix}choice:${command.id}:${item.id}`,
    command,
    choice: item,
    indices,
  }))
}

function currentChoiceKey(lines: ReadonlyArray<Line>) {
  return lines.find((l) => l.kind === "choice" && l.choice.current === true)?.key ?? null
}

function useCursor(lines: ReadonlyArray<Line>) {
  const selectable = lines.filter((l): l is Selectable => l.kind !== "caption")
  const [cursor, setCursor] = useState<string | null>(null)
  const found = selectable.findIndex((l) => l.key === cursor)
  const index = found === -1 ? 0 : found
  const current = selectable[index]
  const list = useRef<HTMLDivElement>(null)
  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" })
  }, [current?.key])
  const move = (step: number) => {
    const next = selectable[Math.max(0, Math.min(selectable.length - 1, index + step))]
    if (next !== undefined) setCursor(next.key)
  }
  return { selectable, current, setCursor, move, list }
}

function ranLabel(command: PaletteCommand, choice?: Choice) {
  if (choice === undefined) return command.title
  const name = command.title.replace(/^Choose the /, "").replace(/…$/, "")
  return `${name.charAt(0).toUpperCase()}${name.slice(1)}: ${choice.label}`
}

function Marked({ text, indices }: { text: string; indices: ReadonlyArray<number> }) {
  if (indices.length === 0) return <>{text}</>
  const marked = new Set(indices)
  return (
    <>
      {Array.from(text).map((char, index) =>
        marked.has(index) ? (
          // oxlint-disable-next-line react/no-array-index-key
          <mark key={index} className="proto-match">
            {char}
          </mark>
        ) : (
          char
        ),
      )}
    </>
  )
}

function LineView({
  line,
  selected,
  dimmed,
  onHover,
  onClick,
  trailing,
  searching,
}: {
  line: Line
  selected: boolean
  dimmed?: boolean
  onHover: () => void
  onClick: () => void
  trailing?: ReactNode
  searching?: boolean
}) {
  if (line.kind === "caption")
    return (
      <div className="proto-pal-caption" role="presentation">
        {line.label}
        {line.note === undefined ? null : (
          <span className="proto-pal-caption-note">{line.note}</span>
        )}
      </div>
    )
  if (line.kind === "choice")
    return (
      <div
        role="option"
        aria-selected={selected}
        className="proto-pal-row"
        {...(dimmed === true && { "data-dimmed": "" })}
        onMouseMove={onHover}
        onClick={onClick}
      >
        <span className="proto-check">
          {line.choice.current === true ? <Icon name="check" size={14} /> : null}
        </span>
        <span className="proto-pal-title">
          <Marked text={line.choice.label} indices={line.indices} />
        </span>
        {line.choice.detail === undefined ? null : (
          <span className="proto-pal-detail">{line.choice.detail}</span>
        )}
      </div>
    )
  const { command } = line
  return (
    <div
      role="option"
      aria-selected={selected}
      className="proto-pal-row"
      {...(dimmed === true && { "data-dimmed": "" })}
      onMouseMove={onHover}
      onClick={onClick}
    >
      <span className="proto-pal-title">
        <Marked text={command.title} indices={line.indices} />
      </span>
      {command.plugin === undefined ? null : <span className="proto-tag">{command.plugin}</span>}
      <span className="proto-pal-end">
        {searching === true ? <span className="proto-pal-group">{command.group}</span> : null}
        {command.key === undefined ? null : <kbd className="proto-keycap">{command.key}</kbd>}
        {trailing}
      </span>
    </div>
  )
}

function Shell({ children, onClose }: { children: ReactNode; onClose: () => void }) {
  return (
    <>
      <div className="proto-scrim" onMouseDown={onClose} />
      <div
        className="proto-pal proto-pal--top"
        role="dialog"
        aria-label="Command palette"
        // Keeps the focus in the field when a row is clicked.
        onMouseDown={(event) => {
          if (!(event.target instanceof HTMLInputElement)) event.preventDefault()
        }}
      >
        {children}
      </div>
    </>
  )
}

function Input({
  placeholder,
  query,
  onQuery,
  onKeyDown,
}: {
  placeholder: string
  query: string
  onQuery: (value: string) => void
  onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => void
}) {
  return (
    <input
      autoFocus
      className="proto-pal-input"
      role="combobox"
      aria-expanded
      aria-label="Command palette"
      placeholder={placeholder}
      value={query}
      onChange={(event) => onQuery(event.target.value)}
      onKeyDown={onKeyDown}
      autoComplete="off"
      spellCheck={false}
    />
  )
}

function Foot({ hints }: { hints: ReadonlyArray<{ key: string; label: string }> }) {
  return (
    <div className="proto-pal-foot">
      <KeyHints hints={hints} />
      <span className="proto-count">
        Runs on <span className="proto-strong">{SESSION}</span>
      </span>
    </div>
  )
}

function More({ open }: { open?: boolean }) {
  return (
    <span className="proto-pal-more" {...(open === true && { "data-open": "" })}>
      <Icon name="chevron-right" size={12} />
    </span>
  )
}

function Back({ onClose, onRun }: PaletteProps) {
  const [query, setQuery] = useState("")
  const [step, setStep] = useState<PaletteCommand | null>(null)
  const [direction, setDirection] = useState<"in" | "out">("in")
  const lines = useMemo(
    () => (step === null ? commandLines(query) : choiceLines(step, query)),
    [step, query],
  )
  const cursor = useCursor(lines)

  const enter = (command: PaletteCommand) => {
    if (command.choices === undefined) return onRun(command.title)
    setStep(command)
    setQuery("")
    setDirection("in")
    cursor.setCursor(currentChoiceKey(choiceLines(command, "")))
  }
  const back = () => {
    const from = step
    setStep(null)
    setQuery("")
    setDirection("out")
    cursor.setCursor(from?.id ?? null)
  }
  const pick = (line: Selectable) =>
    line.kind === "choice" ? onRun(ranLabel(line.command, line.choice)) : enter(line.command)

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return
    const { key } = event
    if (key === "ArrowDown" || key === "ArrowUp") {
      event.preventDefault()
      cursor.move(key === "ArrowDown" ? 1 : -1)
    } else if (key === "Enter" && cursor.current !== undefined) {
      event.preventDefault()
      pick(cursor.current)
    } else if (key === "Escape") {
      event.preventDefault()
      if (step === null) onClose()
      else back()
    } else if (key === "Backspace" && query === "" && step !== null) {
      event.preventDefault()
      back()
    }
  }

  return (
    <Shell onClose={onClose}>
      <div className="proto-pal-field">
        {step === null ? (
          <Icon name="search" size={16} />
        ) : (
          <>
            <button
              type="button"
              className="proto-back"
              aria-label="Back to commands"
              title="Back to commands (Esc)"
              onClick={back}
            >
              <Icon name="arrow-left" size={14} />
            </button>
            <span className="proto-step-title">{step.title.replace(/…$/, "")}</span>
            <span className="proto-step-sep" aria-hidden="true" />
          </>
        )}
        <Input
          key={step?.id ?? "root"}
          placeholder={step?.choices?.placeholder ?? "Run a command"}
          query={query}
          onQuery={(value) => {
            setQuery(value)
            cursor.setCursor(null)
          }}
          onKeyDown={onKeyDown}
        />
      </div>
      {cursor.selectable.length === 0 ? (
        <div className="proto-pal-message">Nothing matches “{query}”.</div>
      ) : (
        <div
          key={step?.id ?? "root"}
          className="proto-pal-list proto-pal-list--tall"
          data-step={direction}
          role="listbox"
          ref={cursor.list}
        >
          {lines.map((line) => (
            <LineView
              key={line.key}
              line={line}
              selected={line === cursor.current}
              searching={query.trim() !== "" && step === null}
              onHover={() => cursor.setCursor(line.key)}
              onClick={() => line.kind !== "caption" && pick(line)}
              trailing={
                line.kind === "command" && line.command.choices !== undefined ? <More /> : null
              }
            />
          ))}
        </div>
      )}
      <Foot
        hints={
          step === null
            ? [
                { key: "↑↓", label: "Move" },
                { key: "↵", label: "Run" },
                { key: "Esc", label: "Close" },
              ]
            : [
                { key: "↑↓", label: "Move" },
                { key: "↵", label: "Pick" },
                { key: "Esc", label: "Back" },
              ]
        }
      />
    </Shell>
  )
}

export const VARIANTS: ReadonlyArray<Variant> = [{ name: "Back arrow", Palette: Back }]
