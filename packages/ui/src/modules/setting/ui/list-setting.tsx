import type {
  PluginSetting,
  PluginSettingField,
  PluginSettingListItem,
  PluginSettingScalar,
} from "@ivin/contracts/setting"
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react"
import { Button, IconButton } from "../../../core/components/button/button.tsx"
import { useDragReorder } from "../../../core/components/drag-reorder/drag-reorder.ts"
import { EmptyMessage } from "../../../core/components/empty-message/empty-message.tsx"
import { ErrorMessage } from "../../../core/components/error-message/error-message.tsx"
import { Icon } from "../../../core/components/icon/icon.tsx"
import { Select } from "../../../core/components/select/select.tsx"
import { Switch } from "../../../core/components/switch/switch.tsx"
import { Text } from "../../../core/components/text/text.tsx"
import { TextField } from "../../../core/components/text-field/text-field.tsx"
import { isMac } from "../../keybinding/adapters/platform.ts"
import {
  dropIndex,
  fieldText,
  itemKeys,
  matchingItem,
  movedItem,
  newItem,
  pendingAfter,
  pendingList,
  regexProblem,
  replacedItem,
  type PendingList,
} from "../rules/list-setting.ts"
import "./list-setting.css"

type Items = ReadonlyArray<PluginSettingListItem>

const capitalized = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)
const withArticle = (noun: string) => `${/^[aeiou]/i.test(noun) ? "an" : "a"} ${noun}`

// Every column but a text field's keeps its width, so a line keeps its place when it turns into fields.
const kindOf = (field: PluginSettingField) =>
  field.type === "boolean" ? "boolean" : field.values !== undefined ? "choice" : "text"

const problemsOf = (fields: ReadonlyArray<PluginSettingField>, item: PluginSettingListItem) =>
  fields.flatMap((field) => {
    const value = item[field.key]
    const problem =
      field.format === "regex" && typeof value === "string" ? regexProblem(value) : null
    return problem === null ? [] : [problem]
  })

function Grip({ onPointerDown }: { onPointerDown?: (event: PointerEvent<HTMLElement>) => void }) {
  return (
    <span className="iv-list-setting__grip" onPointerDown={onPointerDown} aria-hidden="true">
      <Icon name="dots-six-vertical" size={14} />
    </span>
  )
}

const Arrow = () => (
  <span className="iv-list-setting__arrow" aria-hidden="true">
    <Icon name="arrow-right" size={12} />
  </span>
)

function ItemEditor({
  fields,
  item,
  focusKey,
  itemLabel,
  onSave,
  onCancel,
}: {
  fields: ReadonlyArray<PluginSettingField>
  item: PluginSettingListItem
  focusKey: string
  itemLabel: string
  onSave: (item: PluginSettingListItem) => void
  onCancel: () => void
}) {
  const [draft, setDraft] = useState<Record<string, PluginSettingScalar | string>>(() =>
    Object.fromEntries(fields.map((field) => [field.key, item[field.key] ?? ""])),
  )
  const cells = useRef(new Map<string, HTMLElement>())
  useEffect(() => {
    cells.current.get(focusKey)?.querySelector<HTMLElement>("input, button")?.focus()
  }, [focusKey])
  const valueOf = (field: PluginSettingField): PluginSettingScalar | null => {
    const value = draft[field.key]
    if (field.type !== "number") return value ?? ""
    const number = Number(String(value).trim())
    return String(value).trim() !== "" && Number.isFinite(number) ? number : null
  }
  const save = () => {
    const values = fields.map((field) => [field.key, valueOf(field)] as const)
    if (values.some(([, value]) => value === null)) return
    onSave(Object.fromEntries(values) as PluginSettingListItem)
  }
  const problems = problemsOf(fields, draft)
  return (
    <div
      onKeyDown={(event) => {
        if (event.key !== "Escape") return
        event.stopPropagation()
        onCancel()
      }}
    >
      <div className="iv-list-setting__line">
        <Grip />
        {fields.map((field, index) => {
          const label = `${itemLabel}, ${field.title}`
          const value = draft[field.key]
          return [
            index > 0 && <Arrow key={`${field.key}-arrow`} />,
            <span
              key={field.key}
              ref={(element) => {
                if (element === null) cells.current.delete(field.key)
                else cells.current.set(field.key, element)
              }}
              className="iv-list-setting__field"
              data-kind={kindOf(field)}
            >
              {field.type === "boolean" ? (
                <Switch
                  label={label}
                  checked={value === true}
                  onChange={(checked) => setDraft((all) => ({ ...all, [field.key]: checked }))}
                />
              ) : field.values !== undefined ? (
                <Select
                  label={label}
                  value={String(value)}
                  options={field.values.map((choice) => ({ value: choice, label: choice }))}
                  onChange={(choice) => setDraft((all) => ({ ...all, [field.key]: choice }))}
                />
              ) : (
                <TextField
                  label={label}
                  {...(field.format === "regex" && { className: "iv-list-setting__mono" })}
                  spellCheck={false}
                  {...(field.type === "number" && { inputMode: "decimal" as const })}
                  value={String(value)}
                  aria-invalid={
                    valueOf(field) === null ||
                    (field.format === "regex" && regexProblem(String(value)) !== null)
                  }
                  onChange={(event) =>
                    setDraft((all) => ({ ...all, [field.key]: event.target.value }))
                  }
                  onKeyDown={(event) => {
                    if (event.key !== "Enter") return
                    // Else the key's press clicks the line that takes the focus back, which opens it again.
                    event.preventDefault()
                    save()
                  }}
                />
              )}
            </span>,
          ]
        })}
        <span className="iv-list-setting__done">
          <Button size="sm" variant="primary" onClick={save}>
            Done
          </Button>
        </span>
      </div>
      {problems.map((problem) => (
        <div key={problem} className="iv-list-setting__problem">
          <ErrorMessage message={problem} />
        </div>
      ))}
    </div>
  )
}

function ItemLine({
  fields,
  item,
  itemLabel,
  matches,
  disabled,
  onEdit,
  onRemove,
  onPointerDown,
  firstCell,
}: {
  fields: ReadonlyArray<PluginSettingField>
  item: PluginSettingListItem
  itemLabel: string
  matches: boolean
  disabled: boolean
  onEdit: (key: string) => void
  onRemove: () => void
  onPointerDown: (event: PointerEvent<HTMLElement>) => void
  firstCell: (element: HTMLButtonElement | null) => void
}) {
  const summary = fields.map((field) => fieldText(field, item[field.key]) || "empty").join(", ")
  return (
    <>
      <div className="iv-list-setting__line">
        <Grip {...(!disabled && { onPointerDown })} />
        {fields.map((field, index) => {
          const value = item[field.key]
          const text = fieldText(field, value)
          const invalid =
            field.format === "regex" && typeof value === "string" && regexProblem(value) !== null
          return [
            index > 0 && <Arrow key={`${field.key}-arrow`} />,
            <button
              key={field.key}
              ref={index === 0 ? firstCell : undefined}
              type="button"
              className="iv-list-setting__cell"
              data-kind={kindOf(field)}
              data-mono={field.format === "regex" || undefined}
              data-invalid={invalid || undefined}
              disabled={disabled}
              // One stop per line: the first cell; the others are for the pointer.
              tabIndex={index === 0 ? 0 : -1}
              {...(index === 0
                ? { "aria-label": `Edit ${itemLabel}: ${summary}` }
                : { "aria-hidden": true })}
              onClick={() => onEdit(field.key)}
            >
              <span className="iv-list-setting__text">{text === "" ? "Empty" : text}</span>
            </button>,
          ]
        })}
        <span className="iv-list-setting__tag">
          {matches && (
            <Text size="xs" tone="accent">
              Matches
            </Text>
          )}
        </span>
        <span className="iv-list-setting__remove">
          <IconButton
            icon="x"
            size="sm"
            label={`Remove ${itemLabel}`}
            disabled={disabled}
            onClick={onRemove}
          />
        </span>
      </div>
      {problemsOf(fields, item).map((problem) => (
        <div key={problem} className="iv-list-setting__problem">
          <ErrorMessage message={problem} />
        </div>
      ))}
    </>
  )
}

// A plugin's list setting: one line per item, which a click turns into fields; `save` writes the whole list.
export function ListSetting({
  setting,
  disabled,
  writing,
  save: write,
}: {
  // Its value is the file's, without the page's own pending choice.
  setting: PluginSetting
  disabled: boolean
  // A save of the setting is running.
  writing: boolean
  save: (items: Items) => void
}) {
  const fields = setting.items ?? []
  const written: Items = Array.isArray(setting.value) ? setting.value : []
  const [pending, setPending] = useState<PendingList | null>(null)
  const writtenText = JSON.stringify(written)
  useEffect(() => {
    setPending((current) => pendingAfter(current, writtenText, writing))
  }, [writtenText, writing])
  const items = pending?.items ?? written
  const save = (next: Items) => {
    setPending((current) => pendingList(next, writtenText, current))
    write(next)
  }
  const noun = setting.itemName ?? "item"
  const tried = fields.find((field) => field.tryLabel !== undefined)
  const [text, setText] = useState("")
  const [editing, setEditing] = useState<{ index: number; focusKey: string } | null>(null)
  const firstCells = useRef(new Map<number, HTMLButtonElement>())
  const root = useRef<HTMLDivElement>(null)
  const [focusAfter, setFocusAfter] = useState<number | null>(null)
  const keys = itemKeys(items)
  const drag = useDragReorder({
    axis: "y",
    keys,
    onMove: (key, target, placement) => {
      const from = keys.indexOf(key)
      save(movedItem(items, from, dropIndex(from, keys.indexOf(target), placement === "after")))
    },
  })
  useEffect(() => {
    if (focusAfter === null) return
    setFocusAfter(null)
    const cell = firstCells.current.get(Math.min(focusAfter, items.length - 1))
    const add = root.current?.querySelector<HTMLElement>(
      ".iv-list-setting__foot button, .iv-list-setting__empty button",
    )
    ;(cell ?? add)?.focus()
  }, [focusAfter, items.length])

  const match =
    tried === undefined || text.trim() === "" ? -1 : matchingItem(items, tried.key, text.trim())
  const labelOf = (index: number) => `${noun} ${index + 1}`
  const add = () => setEditing({ index: items.length, focusKey: fields[0]?.key ?? "" })
  const finish = (index: number) => {
    setEditing(null)
    setFocusAfter(index)
  }
  const reorderKeys = (index: number) => (event: KeyboardEvent) => {
    if (disabled || editing !== null || !event.altKey) return
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return
    event.preventDefault()
    const to = index + (event.key === "ArrowUp" ? -1 : 1)
    if (to < 0 || to >= items.length) return
    save(movedItem(items, index, to))
    setFocusAfter(to)
  }
  const editor = (index: number, item: PluginSettingListItem, focusKey: string) => (
    <ItemEditor
      fields={fields}
      item={item}
      focusKey={focusKey}
      itemLabel={capitalized(labelOf(index))}
      onSave={(next) => {
        save(replacedItem(items, index, next))
        finish(index)
      }}
      onCancel={() => finish(index)}
    />
  )
  const adding = editing !== null && editing.index === items.length

  return (
    <div ref={root} className="iv-list-setting">
      {tried?.tryLabel !== undefined && items.length > 0 && (
        <div className="iv-list-setting__try">
          <TextField
            label={tried.tryLabel}
            showLabel
            size="sm"
            className="iv-list-setting__mono"
            spellCheck={false}
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
          {text.trim() !== "" && (
            <div aria-live="polite">
              <Text size="sm" tone="muted">
                {match === -1 ? `No ${noun} matches.` : `${capitalized(labelOf(match))} matches.`}
              </Text>
            </div>
          )}
        </div>
      )}
      {items.length === 0 && !adding ? (
        <div className="iv-list-setting__empty">
          <EmptyMessage>No {noun}s yet.</EmptyMessage>
          <Button size="sm" icon="plus" disabled={disabled} onClick={add}>
            Add {withArticle(noun)}
          </Button>
        </div>
      ) : (
        <>
          <ol className="iv-list-setting__list" aria-label={setting.title}>
            {items.map((item, index) => {
              const { onPointerDown, ...reorder } = drag.item(keys[index]!)
              const open = editing?.index === index
              return (
                <li
                  key={keys[index]}
                  {...reorder}
                  className="iv-list-setting__item"
                  data-editing={open || undefined}
                  data-match={(!open && index === match) || undefined}
                  onKeyDown={open ? undefined : reorderKeys(index)}
                >
                  {open ? (
                    editor(index, item, editing.focusKey)
                  ) : (
                    <ItemLine
                      fields={fields}
                      item={item}
                      itemLabel={labelOf(index)}
                      matches={index === match}
                      disabled={disabled || editing !== null}
                      onEdit={(focusKey) => setEditing({ index, focusKey })}
                      onRemove={() => {
                        save(items.filter((_, at) => at !== index))
                        setFocusAfter(index)
                      }}
                      onPointerDown={onPointerDown}
                      firstCell={(element) => {
                        if (element === null) firstCells.current.delete(index)
                        else firstCells.current.set(index, element)
                      }}
                    />
                  )}
                </li>
              )
            })}
            {adding && (
              <li className="iv-list-setting__item" data-editing="">
                {editor(items.length, newItem(fields), editing.focusKey)}
              </li>
            )}
          </ol>
          <div className="iv-list-setting__foot">
            <Button
              size="sm"
              variant="ghost"
              icon="plus"
              disabled={disabled || editing !== null}
              onClick={add}
            >
              Add {withArticle(noun)}
            </Button>
            <Text size="xs" tone="faint">
              Drag {withArticle(noun)}, or {isMac() ? "⌥↑ ⌥↓" : "Alt+↑ Alt+↓"}, to change its rank.
            </Text>
          </div>
        </>
      )}
    </div>
  )
}
