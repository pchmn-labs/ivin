import { Toggle } from "@base-ui/react/toggle"
import { ToggleGroup } from "@base-ui/react/toggle-group"
import type { CompletionFilter, CompletionItem, CompletionLabel } from "@ivin/plugin-api/ui"
import { useAtomValue } from "@effect/atom-react"
import { useEffect, useLayoutEffect, useRef, useState } from "react"
import { fileIconsAtom } from "../../../modules/plugin/atoms/contributions.ts"
import { fileIconOf } from "../../../modules/plugin/rules/file-icon.ts"
import { RelativeTime } from "../../../modules/session/ui/relative-time.tsx"
import { Button } from "../button/button.tsx"
import { ForgeLabel } from "../forge-label/forge-label.tsx"
import { Icon } from "../icon/icon.tsx"
import { KeyHints } from "../key-hints/key-hints.tsx"
import { Pill } from "../pill/pill.tsx"
import { StatusTile } from "../status-tile/status-tile.tsx"
import { type CompletionSheetProps, completionOptionId } from "./completion-sheet.tsx"
import "../../theme/tones.css"
import "./completion-sheet.css"

const HINTS = [
  { key: "↑↓", label: "Move" },
  { key: "↵ Tab", label: "Pick" },
  { key: "Esc", label: "Close" },
]

function Filter({ filter, query }: { filter: CompletionFilter; query: string }) {
  if (filter.menu !== undefined)
    return <FilterMenu filter={filter} query={query} menu={filter.menu} />
  return (
    <ToggleGroup
      multiple
      className="iv-completion-sheet__filter"
      aria-label={filter.label}
      value={[...filter.selected]}
      onValueChange={(next) => filter.onChange(next)}
    >
      {filter.options.map((option) => (
        <Toggle key={option.id} value={option.id} className="iv-completion-sheet__toggle">
          {filter.selected.includes(option.id) && <Icon name="check" size={12} />}
          {option.label}
          {filter.count && (
            <span className="iv-completion-sheet__count">{filter.count(option.id, query)}</span>
          )}
        </Toggle>
      ))}
    </ToggleGroup>
  )
}

function FilterMenu({
  filter,
  query,
  menu,
}: {
  filter: CompletionFilter
  query: string
  menu: string
}) {
  const [open, setOpen] = useState(false)
  const anchor = useRef<HTMLSpanElement>(null)
  const all = filter.options.every((option) => filter.selected.includes(option.id))
  const allIds = filter.options.map((option) => option.id)

  useEffect(() => {
    if (!open) return
    const close = (event: MouseEvent) => {
      if (!anchor.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener("mousedown", close)
    return () => document.removeEventListener("mousedown", close)
  }, [open])

  return (
    <span className="iv-completion-sheet__menu-anchor" ref={anchor}>
      <button
        type="button"
        className="iv-completion-sheet__toggle"
        aria-expanded={open}
        aria-haspopup="true"
        {...(!all && { "data-pressed": "" })}
        onClick={() => setOpen((shown) => !shown)}
      >
        {menu}
        <Icon name="chevron-down" size={12} />
      </button>
      {open && (
        <div className="iv-completion-sheet__menu" role="group" aria-label={filter.label}>
          <div className="iv-completion-sheet__menu-head">
            <span>{filter.label}</span>
            {!all && (
              <Button variant="ghost" size="sm" onClick={() => filter.onChange(allIds)}>
                All
              </Button>
            )}
          </div>
          {filter.options.map((option) => {
            const on = filter.selected.includes(option.id)
            const sole = on && filter.selected.length === 1
            return (
              <div key={option.id} className="iv-completion-sheet__menu-row">
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={on}
                  className="iv-completion-sheet__menu-item"
                  onClick={() =>
                    filter.onChange(
                      on
                        ? filter.selected.filter((id) => id !== option.id)
                        : [...filter.selected, option.id],
                    )
                  }
                >
                  <span className="iv-completion-sheet__menu-check">
                    {on && <Icon name="check" size={12} />}
                  </span>
                  <span className="iv-completion-sheet__menu-name">{option.label}</span>
                </button>
                <span className="iv-completion-sheet__menu-only">
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={sole ? `All ${filter.label.toLowerCase()}` : `Only ${option.label}`}
                    onClick={() => filter.onChange(sole ? allIds : [option.id])}
                  >
                    {sole ? "All" : "Only"}
                  </Button>
                </span>
                {filter.count && (
                  <span className="iv-completion-sheet__count iv-completion-sheet__menu-count">
                    {filter.count(option.id, query)}
                  </span>
                )}
              </div>
            )
          })}
        </div>
      )}
    </span>
  )
}

function Marked({ text, match }: { text: string; match: ReadonlyArray<number> | undefined }) {
  const marked = new Set(match ?? [])
  return Array.from(text).map((char, index) =>
    marked.has(index) ? (
      // oxlint-disable-next-line react/no-array-index-key
      <mark key={index} className="iv-completion-sheet__match">
        {char}
      </mark>
    ) : (
      char
    ),
  )
}

const hasSecondLine = (item: CompletionItem) =>
  (item.pills?.length ?? 0) + (item.labels?.length ?? 0) > 0

// Whole labels give way from the end to "+N"; the pills before them always stay.
function SecondLine({ item }: { item: CompletionItem }) {
  const line = useRef<HTMLSpanElement>(null)
  const more = useRef<HTMLSpanElement>(null)
  const labels = item.labels ?? []
  const content = [...(item.pills ?? []).map((pill) => pill.text), ...labels.map((l) => l.name)]

  useLayoutEffect(() => {
    const box = line.current
    const count = more.current
    if (box === null || count === null) return
    const fit = () => {
      const shown = [...box.querySelectorAll<HTMLElement>("[data-label]")]
      for (const label of shown) label.hidden = false
      count.hidden = true
      let hidden = 0
      while (box.scrollWidth > box.clientWidth && hidden < shown.length) {
        hidden += 1
        shown[shown.length - hidden]!.hidden = true
        count.hidden = false
        count.textContent = `+${hidden}`
      }
    }
    fit()
    const observer = new ResizeObserver(fit)
    observer.observe(box)
    return () => observer.disconnect()
  }, [content.join("\0")])

  return (
    <span className="iv-completion-sheet__pills" ref={line}>
      {item.pills?.map((pill) => (
        <Pill
          key={pill.text}
          tone={pill.tone}
          {...(pill.icon !== undefined && { icon: pill.icon })}
          {...(pill.status !== undefined && { status: pill.status })}
        >
          {pill.text}
        </Pill>
      ))}
      {labels.map((label) => (
        <LabelPill key={label.name} label={label} />
      ))}
      <span className="iv-completion-sheet__more" ref={more} hidden />
    </span>
  )
}

function LabelPill({ label }: { label: CompletionLabel }) {
  return (
    <ForgeLabel color={label.color} data-label>
      <Marked text={label.name} match={label.match} />
    </ForgeLabel>
  )
}

function Label({ item, trigger }: { item: CompletionItem; trigger: string }) {
  const fileIcons = useAtomValue(fileIconsAtom)
  const { fileIcon } = item
  return (
    <span className="iv-completion-sheet__label">
      {item.icon !== undefined && (
        <span className="iv-completion-sheet__icon" aria-hidden>
          <StatusTile icon={item.icon.name} tone={item.icon.tone} label="" />
        </span>
      )}
      {fileIcon === undefined ? (
        <span className="iv-completion-sheet__trigger">{trigger}</span>
      ) : (
        <span className="iv-completion-sheet__icon" aria-hidden>
          {fileIconOf(fileIcons, {
            name: item.label.replace(/\/$/, ""),
            folder: fileIcon.folder,
            open: false,
          }) ?? <Icon name={fileIcon.folder ? "folder" : "file"} size={14} />}
        </span>
      )}
      <Marked text={item.label} match={item.match} />
    </span>
  )
}

export default function CompletionSheetList({
  listId,
  trigger,
  title,
  items,
  active,
  message,
  footer,
  filters,
  query,
  onHover,
  onPick,
}: CompletionSheetProps) {
  const list = useRef<HTMLDivElement>(null)
  const twoLines = items.some(hasSecondLine)

  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" })
  }, [active, items])

  return (
    <div
      className="iv-completion-sheet"
      data-testid="completion-sheet"
      // A click on a row must leave the focus and the caret in the field.
      onMouseDown={(event) => event.preventDefault()}
    >
      <div className="iv-completion-sheet__head">
        <span className="iv-completion-sheet__heading">
          <span className="iv-completion-sheet__head-title">{title}</span>
          {filters?.map((filter) => (
            <Filter key={filter.label} filter={filter} query={query} />
          ))}
        </span>
        <KeyHints hints={HINTS} />
      </div>
      {items.length === 0 ? (
        <div className="iv-completion-sheet__message">{message}</div>
      ) : (
        <div
          className="iv-completion-sheet__list"
          role="listbox"
          id={listId}
          aria-label={title}
          data-two-lines={twoLines || undefined}
          ref={list}
        >
          {items.map((item, index) => (
            <div
              key={item.id}
              id={completionOptionId(listId, index)}
              role="option"
              aria-selected={index === active}
              data-compact={item.description === undefined || undefined}
              className="iv-completion-sheet__option"
              onMouseMove={() => onHover(index)}
              onClick={() => onPick(item)}
            >
              <span className="iv-completion-sheet__line">
                <Label item={item} trigger={trigger} />
                {item.title === undefined ? null : (
                  <span className="iv-completion-sheet__title">{item.title}</span>
                )}
                {item.detail === undefined ? null : (
                  <span className="iv-completion-sheet__detail">{item.detail}</span>
                )}
                {item.note === undefined ? null : (
                  <span className="iv-completion-sheet__note">{item.note}</span>
                )}
                {item.tag === undefined ? null : (
                  <span className="iv-completion-sheet__tag">
                    <span className="iv-completion-sheet__tag-text">{item.tag}</span>
                  </span>
                )}
                {item.updatedAt === undefined ? null : (
                  <span className="iv-completion-sheet__note">
                    <RelativeTime at={item.updatedAt} />
                  </span>
                )}
              </span>
              {item.description === undefined ? null : (
                <span className="iv-completion-sheet__description">{item.description}</span>
              )}
              {hasSecondLine(item) && <SecondLine item={item} />}
            </div>
          ))}
        </div>
      )}
      {footer === undefined ? null : <div className="iv-completion-sheet__footer">{footer}</div>}
    </div>
  )
}
