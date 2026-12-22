import { Dialog as BaseDialog } from "@base-ui/react/dialog"
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react"
import { Icon } from "@ivin/kit"
import { KeyHints } from "../key-hints/key-hints.tsx"
import type { CoreQuickPickItem, CoreQuickPickProps } from "./quick-pick.tsx"
import "./quick-pick.css"

const STATUS_LETTER = {
  modified: "M",
  added: "A",
  untracked: "U",
  deleted: "D",
  conflicted: "C",
} as const

const DEFAULT_HINTS = [
  { key: "↑↓", label: "Move" },
  { key: "↵", label: "Open" },
  { key: "Esc", label: "Close" },
]

function Label({ item }: { item: CoreQuickPickItem }) {
  if (item.match === undefined || item.match.length === 0)
    return <span className="iv-quick-pick__label">{item.label}</span>
  const marked = new Set(item.match)
  return (
    <span className="iv-quick-pick__label">
      {Array.from(item.label).map((char, index) =>
        marked.has(index) ? (
          // oxlint-disable-next-line react/no-array-index-key
          <mark key={index} className="iv-quick-pick__match">
            {char}
          </mark>
        ) : (
          char
        ),
      )}
    </span>
  )
}

interface Row {
  readonly item: CoreQuickPickItem
  readonly index: number
}

interface Group {
  readonly caption?: CoreQuickPickItem["caption"]
  readonly rows: ReadonlyArray<Row>
}

const groupRows = (items: ReadonlyArray<CoreQuickPickItem>): ReadonlyArray<Group> => {
  const groups: Array<{ caption?: CoreQuickPickItem["caption"]; rows: Array<Row> }> = []
  items.forEach((item, index) => {
    if (item.caption !== undefined || groups.length === 0) {
      groups.push({
        ...(item.caption !== undefined && { caption: item.caption }),
        rows: [],
      })
    }
    groups.at(-1)!.rows.push({ item, index })
  })
  return groups
}

export default function QuickPickPopup({
  open,
  onOpenChange,
  label,
  placeholder,
  query,
  onQueryChange,
  items,
  onPick,
  message,
  footer,
  hints = DEFAULT_HINTS,
  plainDetail = false,
  head,
  notice,
  highlight,
  onHighlightChange,
  inputRef,
  onFieldKeyDown,
  onEscape,
  returnFocus = true,
}: CoreQuickPickProps) {
  const listId = useId()
  const list = useRef<HTMLDivElement>(null)
  const highlightAt = () =>
    Math.max(
      0,
      items.findIndex((item) => item.id === highlight),
    )
  const [highlighted, setHighlighted] = useState(highlightAt)
  const [shown, setShown] = useState({ items, query })
  const [pendingQuery, setPendingQuery] = useState(false)
  if (shown.query !== query) {
    setShown({ items, query })
    setHighlighted(highlightAt())
    setPendingQuery(true)
  } else if (shown.items !== items) {
    if (pendingQuery) {
      setPendingQuery(false)
      setHighlighted(highlightAt())
    } else {
      const previousId = shown.items[Math.min(highlighted, shown.items.length - 1)]?.id
      const preserved =
        previousId === undefined ? -1 : items.findIndex((item) => item.id === previousId)
      setShown({ items, query })
      setHighlighted(preserved !== -1 ? preserved : highlightAt())
    }
  }
  const current = items[Math.min(highlighted, items.length - 1)]
  const showList = message === undefined && items.length > 0
  const optionId = (index: number) => `${listId}-${index}`

  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" })
  }, [highlighted, items])

  useEffect(() => {
    onHighlightChange?.(current?.id)
  }, [current?.id, onHighlightChange])

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return
    onFieldKeyDown?.(event)
    if (event.defaultPrevented) return
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault()
      setPendingQuery(false)
      const step = event.key === "ArrowDown" ? 1 : -1
      setHighlighted((index) => Math.max(0, Math.min(items.length - 1, index + step)))
    } else if (event.key === "Enter" && current !== undefined && showList) {
      event.preventDefault()
      onPick(current.id)
    }
  }

  const option = ({ item, index }: Row) => (
    <div
      key={item.id}
      id={optionId(index)}
      role="option"
      aria-selected={item === current}
      className="iv-quick-pick__option"
      data-status={item.status}
      data-muted={item.muted || undefined}
      onMouseMove={() => {
        setPendingQuery(false)
        setHighlighted(index)
      }}
      onClick={() => onPick(item.id)}
    >
      {item.leading === undefined ? <Icon name="file" size={14} /> : item.leading}
      <Label item={item} />
      {item.badge}
      {item.detail === undefined ? null : (
        <span className="iv-quick-pick__detail">{item.detail}</span>
      )}
      {item.status === undefined ? null : (
        <span className="iv-quick-pick__status" aria-hidden>
          {STATUS_LETTER[item.status]}
        </span>
      )}
      {item.trailing === undefined ? null : (
        <span className="iv-quick-pick__end">{item.trailing}</span>
      )}
    </div>
  )

  const listContent = (): ReactNode => {
    const groups = groupRows(items)
    if (groups.every((group) => group.caption === undefined))
      return items.map((item, index) => option({ item, index }))
    return groups.map((group, groupIndex) => {
      const captionId = `${listId}-group-${groupIndex}`
      return (
        <div
          key={groupIndex}
          role="group"
          {...(group.caption !== undefined && { "aria-labelledby": captionId })}
        >
          {group.caption === undefined ? null : (
            <div id={captionId} className="iv-quick-pick__caption" role="presentation">
              {group.caption.label}
              {group.caption.note === undefined ? null : (
                <span className="iv-quick-pick__caption-note">{group.caption.note}</span>
              )}
            </div>
          )}
          {group.rows.map(option)}
        </div>
      )
    })
  }

  return (
    <BaseDialog.Root
      open={open}
      onOpenChange={(next, details) => {
        if (!next && details.reason === "escape-key" && onEscape?.() === true) {
          details.cancel()
          return
        }
        onOpenChange(next)
      }}
    >
      <BaseDialog.Portal>
        <BaseDialog.Backdrop className="iv-quick-pick__backdrop" />
        <BaseDialog.Popup
          className="iv-quick-pick"
          aria-label={label}
          finalFocus={returnFocus}
          data-plain-detail={plainDetail || undefined}
        >
          <div className="iv-quick-pick__field">
            {head ?? <Icon name="search" size={16} />}
            <input
              ref={inputRef}
              className="iv-quick-pick__input"
              type="text"
              role="combobox"
              aria-label={label}
              aria-expanded={showList}
              aria-controls={showList ? listId : undefined}
              aria-autocomplete="list"
              {...(showList &&
                current !== undefined && {
                  "aria-activedescendant": optionId(items.indexOf(current)),
                })}
              placeholder={placeholder}
              value={query}
              onChange={(event) => onQueryChange(event.target.value)}
              onKeyDown={onKeyDown}
              autoComplete="off"
              spellCheck={false}
            />
          </div>
          {notice === undefined ? null : <div className="iv-quick-pick__notice">{notice}</div>}
          {showList ? (
            <div
              className="iv-quick-pick__list"
              role="listbox"
              id={listId}
              aria-label={label}
              ref={list}
            >
              {listContent()}
            </div>
          ) : message === undefined ? null : (
            <div className="iv-quick-pick__message">{message}</div>
          )}
          <div className="iv-quick-pick__foot">
            <KeyHints hints={hints} />
            {footer === undefined ? null : <span className="iv-quick-pick__count">{footer}</span>}
          </div>
        </BaseDialog.Popup>
      </BaseDialog.Portal>
    </BaseDialog.Root>
  )
}
