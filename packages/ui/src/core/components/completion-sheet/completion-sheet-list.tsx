import { Toggle } from "@base-ui/react/toggle"
import { ToggleGroup } from "@base-ui/react/toggle-group"
import type { CompletionFilter, CompletionItem, CompletionLabel } from "@ivin/plugin-api/ui"
import { useAtomValue } from "@effect/atom-react"
import { useEffect, useLayoutEffect, useRef, type CSSProperties } from "react"
import { fileIconsAtom } from "../../../modules/plugin/atoms/contributions.ts"
import { fileIconOf } from "../../../modules/plugin/rules/file-icon.ts"
import { RelativeTime } from "../../../modules/session/ui/relative-time.tsx"
import { Icon } from "../icon/icon.tsx"
import { KeyHints } from "../key-hints/key-hints.tsx"
import { Pill } from "../pill/pill.tsx"
import { StatusTile } from "../status-tile/status-tile.tsx"
import { type CompletionSheetProps, completionOptionId } from "./completion-sheet.tsx"
import "../../theme/tones.css"
import "./completion-sheet.css"
import "./forge-label.css"

const HINTS = [
  { key: "↑↓", label: "Move" },
  { key: "↵ Tab", label: "Pick" },
  { key: "Esc", label: "Close" },
]

function Filter({ filter, query }: { filter: CompletionFilter; query: string }) {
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
  })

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
    <span
      className="iv-completion-sheet__label-pill"
      data-label
      data-colored={label.color !== undefined || undefined}
      {...(label.color !== undefined && {
        style: { "--iv-label": label.color } as CSSProperties,
      })}
    >
      <Marked text={label.name} match={label.match} />
    </span>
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
  filter,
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
          <span>{title}</span>
          {filter && <Filter filter={filter} query={query} />}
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
                  <span className="iv-completion-sheet__tag">{item.tag}</span>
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
