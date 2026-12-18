import { Popover } from "@base-ui/react/popover"
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react"
import { Icon } from "../icon/icon.tsx"
import { KeyHints } from "../key-hints/key-hints.tsx"
import { SearchField } from "../search-field/search-field.tsx"
import type { ColumnMenuColumn, ColumnMenuProps } from "./column-menu.tsx"
import "./column-menu.css"

interface Spot {
  readonly column: number
  readonly row: number
}

const itemsOf = (column: ColumnMenuColumn) => column.sections.flatMap((section) => section.items)

const usable = (columns: ReadonlyArray<ColumnMenuColumn>, { column, row }: Spot) => {
  const item = columns[column] && itemsOf(columns[column])[row]
  return item !== undefined && !item.disabled
}

const checkedRowOf = (column: ColumnMenuColumn): number => {
  const items = itemsOf(column)
  const checked = items.findIndex((item) => item.checked && !item.disabled)
  if (checked >= 0) return checked
  return items.findIndex((item) => item.checked)
}

const columnSignatures = (columns: ReadonlyArray<ColumnMenuColumn>) =>
  columns.map(
    (column) =>
      `${column.key}:${itemsOf(column)
        .map((item) => item.value)
        .join("\0")}`,
  )

const startRowOf = (column: ColumnMenuColumn): number => {
  const items = itemsOf(column)
  const checked = items.findIndex((item) => item.checked && !item.disabled)
  return checked >= 0
    ? checked
    : Math.max(
        0,
        items.findIndex((item) => !item.disabled),
      )
}

const startSpot = (columns: ReadonlyArray<ColumnMenuColumn>, startColumn?: string): Spot => {
  const column = Math.max(
    0,
    columns.findIndex((candidate) => candidate.key === startColumn),
  )
  return { column, row: startRowOf(columns[column]!) }
}

// Offset inside `ancestor` in unscaled layout pixels, so an opening scale transform does not cut scroll short.
const offsetTopIn = (element: HTMLElement, ancestor: HTMLElement): number | null => {
  let top = 0
  let current: HTMLElement | null = element
  while (current !== null && current !== ancestor) {
    top += current.offsetTop
    current = current.offsetParent as HTMLElement | null
  }
  return current === ancestor ? top : null
}

// scrollIntoView would leave the option under the column's sticky heading.
const revealUnderHeading = (option: HTMLElement) => {
  const column = option.closest<HTMLElement>(".iv-column-menu__column")
  if (!column) return
  const top = offsetTopIn(option, column)
  if (top === null) return
  const heading = column.querySelector<HTMLElement>(".iv-column-menu__heading")?.offsetHeight ?? 0
  const bottom = top + option.offsetHeight
  if (top < column.scrollTop + heading) column.scrollTop = Math.max(0, top - heading)
  else if (bottom > column.scrollTop + column.clientHeight)
    column.scrollTop = bottom - column.clientHeight
}

const centerUnderHeading = (option: HTMLElement) => {
  const column = option.closest<HTMLElement>(".iv-column-menu__column")
  if (!column) return
  const top = offsetTopIn(option, column)
  if (top === null) return
  const heading = column.querySelector<HTMLElement>(".iv-column-menu__heading")?.offsetHeight ?? 0
  const visible = column.clientHeight - heading
  const slack = Math.max(0, (visible - option.offsetHeight) / 2)
  column.scrollTop = Math.max(0, top - heading - slack)
}

const isTyping = (event: KeyboardEvent) =>
  event.key.length === 1 && event.key !== " " && !event.metaKey && !event.ctrlKey && !event.altKey

const stepRow = (columns: ReadonlyArray<ColumnMenuColumn>, spot: Spot, step: 1 | -1): Spot => {
  const count = itemsOf(columns[spot.column]!).length
  for (let offset = 1; offset < count; offset++) {
    const row = (spot.row + step * offset + count) % count
    if (usable(columns, { column: spot.column, row })) return { column: spot.column, row }
  }
  return spot
}

const edgeRow = (columns: ReadonlyArray<ColumnMenuColumn>, column: number, last: boolean): Spot => {
  const rows = itemsOf(columns[column]!).map((_, row) => row)
  const row = (last ? rows.reverse() : rows).find((candidate) =>
    usable(columns, { column, row: candidate }),
  )
  return row === undefined ? { column, row: 0 } : { column, row }
}

const stepColumn = (columns: ReadonlyArray<ColumnMenuColumn>, spot: Spot, step: 1 | -1): Spot => {
  for (let offset = 1; offset < columns.length; offset++) {
    const column = (spot.column + step * offset + columns.length) % columns.length
    const rows = itemsOf(columns[column]!)
      .map((_, row) => row)
      .filter((row) => usable(columns, { column, row }))
    if (rows.length === 0) continue
    const row = rows.reduce((best, row) =>
      Math.abs(row - spot.row) < Math.abs(best - spot.row) ? row : best,
    )
    return { column, row }
  }
  return spot
}

export default function ColumnMenuPopup({
  label,
  trigger,
  columns,
  onPick,
  open,
  onOpenChange,
  startColumn,
  hint,
  children,
}: ColumnMenuProps) {
  const id = useId()
  const body = useRef<HTMLDivElement>(null)
  const [spot, setSpot] = useState<Spot>(() => startSpot(columns, startColumn))
  const previousSignatures = useRef<ReadonlyArray<string>>([])
  const optionId = ({ column, row }: Spot) => `${id}-${column}-${row}`
  const current = columns[spot.column]
  const highlighted = current && itemsOf(current)[spot.row]
  const signatures = columnSignatures(columns)
  const signaturesKey = signatures.join("\x1f")

  useEffect(() => {
    if (open) setSpot(startSpot(columns, startColumn))
    // Only on opening: a pick re-renders the columns and must keep the highlight.
  }, [open, startColumn])

  useEffect(() => {
    if (!open) {
      previousSignatures.current = []
      return
    }
    const previous = previousSignatures.current
    previousSignatures.current = signatures
    const changed = columns
      .map((column, index) =>
        signatures[index] !== previous[index] && !column.search?.value ? index : -1,
      )
      .filter((index) => index >= 0)
    if (changed.length === 0) return
    if (previous.length > 0 && changed.includes(spot.column)) {
      setSpot({ column: spot.column, row: startRowOf(columns[spot.column]!) })
    }
    // On opening, the popup is laid out only after this effect.
    const frame = requestAnimationFrame(() => {
      for (const columnIndex of changed) {
        const row = checkedRowOf(columns[columnIndex]!)
        if (row < 0) continue
        const option = document.getElementById(optionId({ column: columnIndex, row }))
        if (option) centerUnderHeading(option)
      }
    })
    return () => cancelAnimationFrame(frame)
  }, [open, signaturesKey])

  useEffect(() => {
    if (!open) return
    // On opening, the popup is laid out only after this effect.
    const frame = requestAnimationFrame(() => {
      const option = document.getElementById(optionId(spot))
      if (option) revealUnderHeading(option)
    })
    return () => cancelAnimationFrame(frame)
  }, [open, spot])

  const pick = (at: Spot) => {
    const item = itemsOf(columns[at.column]!)[at.row]
    if (!item || item.disabled) return
    setSpot(at)
    onPick(columns[at.column]!.key, item.value)
  }

  const searchAt = columns.findIndex((column) => column.search !== undefined)
  const search = columns[searchAt]?.search
  const searchBox = useRef<HTMLDivElement>(null)
  const searchInput = () => searchBox.current?.querySelector("input") ?? null

  useEffect(() => {
    if (search?.value) setSpot(edgeRow(columns, searchAt, false))
  }, [search?.value])

  const onKeyDown = (event: KeyboardEvent) => {
    const inSearch = event.target === searchInput()
    if (search !== undefined && !inSearch && isTyping(event)) {
      // Focused before the key's default action, so the character lands in the field.
      searchInput()?.focus()
      return
    }
    if (inSearch && ["ArrowLeft", "ArrowRight", "Home", "End", " "].includes(event.key)) return
    // The field cleared itself; the menu stays open.
    if (inSearch && event.key === "Escape" && search?.value) {
      event.stopPropagation()
      return
    }
    const moves: Record<string, () => Spot> = {
      ArrowDown: () => stepRow(columns, spot, 1),
      ArrowUp: () => stepRow(columns, spot, -1),
      ArrowRight: () => stepColumn(columns, spot, 1),
      ArrowLeft: () => stepColumn(columns, spot, -1),
      Home: () => edgeRow(columns, spot.column, false),
      End: () => edgeRow(columns, spot.column, true),
    }
    const move = moves[event.key]
    if (move) setSpot(move())
    else if (event.key === "Enter" || event.key === " ") pick(spot)
    else return
    event.preventDefault()
  }

  return (
    <Popover.Root open={open} onOpenChange={onOpenChange}>
      <Popover.Trigger render={trigger} />
      <Popover.Portal>
        <Popover.Positioner
          side="top"
          align="start"
          sideOffset={4}
          collisionPadding={8}
          collisionAvoidance={{ side: "none", align: "shift", fallbackAxisSide: "none" }}
        >
          <Popover.Popup className="iv-column-menu" initialFocus={body} aria-label={label}>
            <div
              ref={body}
              className="iv-column-menu__columns"
              role="group"
              aria-label={label}
              tabIndex={0}
              aria-activedescendant={highlighted ? optionId(spot) : undefined}
              onKeyDown={onKeyDown}
            >
              {columns.map((column, columnIndex) => {
                let row = 0
                return (
                  <div
                    key={column.key}
                    className="iv-column-menu__column"
                    data-search={column.search === undefined ? undefined : ""}
                  >
                    <div className="iv-column-menu__heading">
                      <span aria-hidden="true">{column.label}</span>
                      {column.search && (
                        <div ref={searchBox} className="iv-column-menu__search">
                          <SearchField
                            label={column.search.label}
                            placeholder={column.search.label}
                            value={column.search.value}
                            onChange={column.search.onChange}
                          />
                        </div>
                      )}
                    </div>
                    <div role="listbox" aria-label={column.label}>
                      {column.sections.map((section, sectionIndex) => (
                        <div
                          key={section.label ?? sectionIndex}
                          className="iv-column-menu__section"
                          role="group"
                          aria-label={section.label}
                        >
                          {section.label && (
                            <div className="iv-column-menu__subheading" aria-hidden="true">
                              {section.label}
                            </div>
                          )}
                          {section.items.map((item) => {
                            const at = { column: columnIndex, row: row++ }
                            const isHighlighted = at.column === spot.column && at.row === spot.row
                            return (
                              <div
                                key={item.value}
                                id={optionId(at)}
                                className="iv-column-menu__item"
                                role="option"
                                aria-labelledby={`${optionId(at)}-label`}
                                aria-describedby={
                                  item.description ? `${optionId(at)}-description` : undefined
                                }
                                aria-selected={item.checked}
                                aria-disabled={item.disabled || undefined}
                                data-highlighted={(isHighlighted && !item.disabled) || undefined}
                                data-testid={item.testId}
                                onMouseMove={() => {
                                  if (!item.disabled && !isHighlighted) setSpot(at)
                                }}
                                onClick={() => pick(at)}
                              >
                                {item.icon && (
                                  <span className="iv-column-menu__icon">{item.icon}</span>
                                )}
                                <span className="iv-column-menu__text">
                                  <span
                                    id={`${optionId(at)}-label`}
                                    className="iv-column-menu__label"
                                    title={item.label}
                                  >
                                    {item.label}
                                  </span>
                                  {item.description && (
                                    <span
                                      id={`${optionId(at)}-description`}
                                      className="iv-column-menu__description"
                                    >
                                      {item.description}
                                    </span>
                                  )}
                                </span>
                                <span className="iv-column-menu__check">
                                  {item.checked && !item.disabled && (
                                    <Icon name="check" size={14} label="Current" />
                                  )}
                                </span>
                              </div>
                            )
                          })}
                        </div>
                      ))}
                    </div>
                    {column.loading !== undefined && (
                      <div className="iv-column-menu__loading" role="status">
                        <Icon name="loader" size={12} />
                        <span>{column.loading}</span>
                      </div>
                    )}
                    {column.search?.value && itemsOf(column).length === 0 && (
                      <div className="iv-column-menu__note">
                        No match for “{column.search.value}”
                      </div>
                    )}
                    {column.note && <div className="iv-column-menu__note">{column.note}</div>}
                  </div>
                )
              })}
            </div>
            {children}
            <div className="iv-column-menu__foot">
              <span className="iv-column-menu__hint">{hint}</span>
              <KeyHints
                hints={[
                  { key: "↑↓ ←→", label: "Move" },
                  { key: "↵", label: "Pick" },
                  { key: "Esc", label: "Close" },
                ]}
              />
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  )
}
