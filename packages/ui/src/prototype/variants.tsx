import dots from "@phosphor-icons/core/assets/regular/dots-six-vertical.svg?raw"
import { useState, type KeyboardEvent } from "react"
import { Button, IconButton } from "../core/components/button/button.tsx"
import { useDragReorder } from "../core/components/drag-reorder/drag-reorder.ts"
import { EmptyMessage } from "../core/components/empty-message/empty-message.tsx"
import { ErrorMessage } from "../core/components/error-message/error-message.tsx"
import { Icon } from "../core/components/icon/icon.tsx"
import { Menu } from "../core/components/menu/menu.tsx"
import { Select } from "../core/components/select/select.tsx"
import { Text } from "../core/components/text/text.tsx"
import { TextField } from "../core/components/text-field/text-field.tsx"
import {
  PLACES,
  firstMatch,
  regexProblem,
  type Place,
  type Rule,
  type RulesModel,
} from "./model.ts"
import type { Variant } from "./stage.tsx"

const Handle = () => (
  <span className="proto-handle" aria-hidden="true" dangerouslySetInnerHTML={{ __html: dots }} />
)

// Saved on Enter or blur, as the settings page's text fields are; Escape puts the saved one back.
function PatternField({
  rule,
  model,
  autoFocus,
  label = "Address pattern",
}: {
  rule: Rule
  model: RulesModel
  autoFocus?: boolean
  label?: string
}) {
  const [draft, setDraft] = useState<string | null>(null)
  const commit = () => {
    if (draft !== null && draft !== rule.pattern) model.update(rule.id, { pattern: draft })
    setDraft(null)
  }
  return (
    <TextField
      label={label}
      className="proto-pattern"
      placeholder="^https://example\.com/"
      spellCheck={false}
      value={draft ?? rule.pattern}
      autoFocus={autoFocus}
      aria-invalid={regexProblem(rule.pattern) !== null}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === "Enter") commit()
        if (event.key === "Escape" && draft !== null) {
          event.stopPropagation()
          setDraft(null)
        }
      }}
    />
  )
}

function PlaceSelect({ rule, model }: { rule: Rule; model: RulesModel }) {
  return (
    <Select
      label="Open in"
      value={rule.openIn}
      options={PLACES}
      onChange={(value) => model.update(rule.id, { openIn: value as Place })}
    />
  )
}

const reorderKeys = (model: RulesModel, id: string) => (event: KeyboardEvent) => {
  if (!event.altKey || (event.key !== "ArrowUp" && event.key !== "ArrowDown")) return
  event.preventDefault()
  model.move(id, event.key === "ArrowUp" ? -1 : 1)
  // The row stays mounted under its key, so focus stays in the field that had it.
  const focused = document.activeElement as HTMLElement | null
  requestAnimationFrame(() => focused?.focus())
}

function Empty({ onAdd }: { onAdd: () => void }) {
  return (
    <div className="proto-empty">
      <EmptyMessage>No rules: every web link opens where Open web links in says.</EmptyMessage>
      <Button size="sm" icon="plus" onClick={onAdd}>
        Add a rule
      </Button>
    </div>
  )
}

function useAdd(model: RulesModel) {
  const [added, setAdded] = useState<string | null>(null)
  return { added, add: () => setAdded(model.add()), done: () => setAdded(null) }
}

// Every rule's fields in place, reordered by its handle or ⌥↑ ⌥↓.
function Table({ model }: { model: RulesModel }) {
  const { added, add } = useAdd(model)
  const drag = useDragReorder({
    axis: "y",
    keys: model.rules.map((rule) => rule.id),
    onMove: (id, target, placement) => model.moveTo(id, target, placement === "after"),
  })
  if (model.rules.length === 0) return <Empty onAdd={add} />
  return (
    <div className="proto-table">
      <div className="proto-table-head" aria-hidden="true">
        <span />
        <Text size="xs" tone="faint">
          Address pattern
        </Text>
        <Text size="xs" tone="faint">
          Open in
        </Text>
        <span />
      </div>
      <ol className="proto-table-list" aria-label="Rules by address">
        {model.rules.map((rule) => {
          const { onPointerDown, ...item } = drag.item(rule.id)
          const problem = regexProblem(rule.pattern)
          return (
            <li
              key={rule.id}
              {...item}
              className="proto-table-row"
              onKeyDown={reorderKeys(model, rule.id)}
            >
              <span className="proto-table-grip" onPointerDown={onPointerDown}>
                <Handle />
              </span>
              <PatternField rule={rule} model={model} autoFocus={rule.id === added} />
              <PlaceSelect rule={rule} model={model} />
              <span className="proto-row-action">
                <IconButton
                  icon="x"
                  size="sm"
                  label="Remove rule"
                  onClick={() => model.remove(rule.id)}
                />
              </span>
              {problem !== null && (
                <div className="proto-table-error">
                  <ErrorMessage message={problem} />
                </div>
              )}
            </li>
          )
        })}
      </ol>
      <div className="proto-foot">
        <Button size="sm" variant="ghost" icon="plus" onClick={add}>
          Add a rule
        </Button>
        <Text size="xs" tone="faint">
          Drag a rule, or ⌥↑ ⌥↓, to change its rank.
        </Text>
      </div>
    </div>
  )
}

// Each rule reads as a sentence under its rank; moving and removing sit in its menu.
function Ranked({ model }: { model: RulesModel }) {
  const { added, add } = useAdd(model)
  if (model.rules.length === 0) return <Empty onAdd={add} />
  const last = model.rules.length - 1
  return (
    <div className="proto-ranked">
      <ol className="proto-ranked-list" aria-label="Rules by address">
        {model.rules.map((rule, index) => {
          const problem = regexProblem(rule.pattern)
          return (
            <li
              key={rule.id}
              className="proto-ranked-row"
              data-invalid={problem !== null || undefined}
            >
              <span className="proto-rank" aria-hidden="true">
                {index + 1}
              </span>
              <div className="proto-ranked-body">
                <div className="proto-ranked-sentence">
                  <Text tone="muted">Links matching</Text>
                  <PatternField
                    rule={rule}
                    model={model}
                    autoFocus={rule.id === added}
                    label={`Rule ${index + 1}, address pattern`}
                  />
                  <Text tone="muted">open in</Text>
                  <PlaceSelect rule={rule} model={model} />
                  <Menu
                    align="end"
                    trigger={
                      <IconButton icon="ellipsis" size="sm" label={`Rule ${index + 1} actions`} />
                    }
                    items={[
                      {
                        label: "Move up",
                        icon: "arrow-up",
                        disabled: index === 0,
                        onSelect: () => model.move(rule.id, -1),
                      },
                      {
                        label: "Move down",
                        icon: "arrow-down",
                        disabled: index === last,
                        onSelect: () => model.move(rule.id, 1),
                      },
                      "separator",
                      {
                        label: "Remove",
                        icon: "trash",
                        danger: true,
                        onSelect: () => model.remove(rule.id),
                      },
                    ]}
                  />
                </div>
                {problem !== null && <ErrorMessage message={problem} />}
              </div>
            </li>
          )
        })}
      </ol>
      <div className="proto-foot">
        <Button size="sm" variant="ghost" icon="plus" onClick={add}>
          Add a rule
        </Button>
        <Text size="xs" tone="faint">
          Rule 1 is tried first.
        </Text>
      </div>
    </div>
  )
}

function RuleEditor({
  rule,
  model,
  onDone,
}: {
  rule: Rule
  model: RulesModel
  onDone: () => void
}) {
  const [pattern, setPattern] = useState(rule.pattern)
  const [openIn, setOpenIn] = useState<Place>(rule.openIn)
  const problem = regexProblem(pattern)
  const save = () => {
    model.update(rule.id, { pattern, openIn })
    onDone()
  }
  return (
    <div
      className="proto-edit"
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.stopPropagation()
          if (rule.pattern === "") model.remove(rule.id)
          onDone()
        }
      }}
    >
      <div className="proto-edit-fields">
        <TextField
          label="Address pattern"
          className="proto-pattern"
          placeholder="^https://example\.com/"
          spellCheck={false}
          autoFocus
          value={pattern}
          aria-invalid={problem !== null}
          onChange={(event) => setPattern(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") save()
          }}
        />
        <Select
          label="Open in"
          value={openIn}
          options={PLACES}
          onChange={(value) => setOpenIn(value as Place)}
        />
        <Button size="sm" variant="primary" onClick={save}>
          Done
        </Button>
      </div>
      {problem !== null && <ErrorMessage message={problem} />}
    </div>
  )
}

// Rules read as a list; one opens for editing at a time, and an address typed above shows which rule takes it.
function Tester({ model }: { model: RulesModel }) {
  const [editing, setEditing] = useState<string | null>(null)
  const [address, setAddress] = useState("https://www.figma.com/design/Qx81/Onboarding")
  const drag = useDragReorder({
    axis: "y",
    keys: model.rules.map((rule) => rule.id),
    onMove: (id, target, placement) => model.moveTo(id, target, placement === "after"),
  })
  const add = () => setEditing(model.add())
  const match = address.trim() === "" ? -2 : firstMatch(model.rules, address.trim())
  const fallback = model.openLinksIn
  return (
    <div className="proto-tester">
      <div className="proto-try">
        <TextField
          label="Try an address"
          showLabel
          size="sm"
          spellCheck={false}
          placeholder="https://"
          value={address}
          onChange={(event) => setAddress(event.target.value)}
        />
        <div className="proto-try-result" aria-live="polite">
          {match === -2 ? (
            <Text size="sm" tone="faint">
              Paste a link to see where it opens.
            </Text>
          ) : match === -1 ? (
            <Text size="sm" tone="muted">
              No rule matches: opens in <strong>{fallback}</strong>, as Open web links in says.
            </Text>
          ) : (
            <Text size="sm" tone="muted">
              Rule {match + 1} matches: opens in <strong>{model.rules[match]!.openIn}</strong>.
            </Text>
          )}
        </div>
      </div>
      {model.rules.length === 0 ? (
        <Empty onAdd={add} />
      ) : (
        <>
          <ol className="proto-read-list" aria-label="Rules by address">
            {model.rules.map((rule, index) => {
              const { onPointerDown, ...item } = drag.item(rule.id)
              const problem = regexProblem(rule.pattern)
              if (rule.id === editing) {
                return (
                  <li key={rule.id} {...item} className="proto-read-row" data-editing="">
                    <RuleEditor rule={rule} model={model} onDone={() => setEditing(null)} />
                  </li>
                )
              }
              return (
                <li
                  key={rule.id}
                  {...item}
                  className="proto-read-row"
                  data-match={index === match || undefined}
                  onKeyDown={reorderKeys(model, rule.id)}
                >
                  <div className="proto-read-line">
                    <span className="proto-table-grip" onPointerDown={onPointerDown}>
                      <Handle />
                    </span>
                    <button
                      type="button"
                      className="proto-read-main"
                      aria-label={`Edit rule ${index + 1}: ${rule.pattern || "no pattern"}, opens in ${rule.openIn}`}
                      onClick={() => setEditing(rule.id)}
                    >
                      <span className="proto-read-pattern">
                        {problem !== null && (
                          <span className="proto-read-alert">
                            <Icon name="circle-alert" size={14} />
                          </span>
                        )}
                        <Text
                          mono
                          size="sm"
                          truncate
                          tone={rule.pattern === "" ? "faint" : "default"}
                        >
                          {rule.pattern || "No pattern"}
                        </Text>
                      </span>
                      <Icon name="arrow-right" size={12} />
                      <span className="proto-read-place">
                        <Text size="sm" tone="muted">
                          {rule.openIn}
                        </Text>
                      </span>
                      {index === match && (
                        <span className="proto-match-tag">
                          <Text size="xs" tone="accent">
                            Matches
                          </Text>
                        </span>
                      )}
                    </button>
                    <span className="proto-row-action">
                      <IconButton
                        icon="x"
                        size="sm"
                        label={`Remove rule ${index + 1}`}
                        onClick={() => model.remove(rule.id)}
                      />
                    </span>
                  </div>
                  {problem !== null && (
                    <div className="proto-read-error">
                      <ErrorMessage message={problem} />
                    </div>
                  )}
                </li>
              )
            })}
          </ol>
          <div className="proto-foot">
            <Button size="sm" variant="ghost" icon="plus" onClick={add}>
              Add a rule
            </Button>
            <Text size="xs" tone="faint">
              Drag a rule, or ⌥↑ ⌥↓, to change its rank.
            </Text>
          </div>
        </>
      )}
    </div>
  )
}

export const VARIANTS: ReadonlyArray<Variant> = [
  { name: "Table", Body: Table },
  { name: "Ranked", Body: Ranked },
  { name: "Tester", Body: Tester },
]
