import dots from "@phosphor-icons/core/assets/regular/dots-six-vertical.svg?raw"
import { useState, type KeyboardEvent, type ReactNode } from "react"
import { Button, IconButton } from "../core/components/button/button.tsx"
import { useDragReorder } from "../core/components/drag-reorder/drag-reorder.ts"
import { EmptyMessage } from "../core/components/empty-message/empty-message.tsx"
import { ErrorMessage } from "../core/components/error-message/error-message.tsx"
import { Icon } from "../core/components/icon/icon.tsx"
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

const SAMPLE_ADDRESS = "https://www.figma.com/design/Qx81/Onboarding"

const Handle = () => (
  <span className="proto-handle" aria-hidden="true" dangerouslySetInnerHTML={{ __html: dots }} />
)

const reorderKeys = (model: RulesModel, id: string) => (event: KeyboardEvent) => {
  if (!event.altKey || (event.key !== "ArrowUp" && event.key !== "ArrowDown")) return
  event.preventDefault()
  model.move(id, event.key === "ArrowUp" ? -1 : 1)
  const focused = document.activeElement as HTMLElement | null
  requestAnimationFrame(() => focused?.focus())
}

function useRulesDrag(model: RulesModel) {
  return useDragReorder({
    axis: "y",
    keys: model.rules.map((rule) => rule.id),
    onMove: (id, target, placement) => model.moveTo(id, target, placement === "after"),
  })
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

function Foot({ onAdd }: { onAdd: () => void }) {
  return (
    <div className="proto-foot">
      <Button size="sm" variant="ghost" icon="plus" onClick={onAdd}>
        Add a rule
      </Button>
      <Text size="xs" tone="faint">
        Drag a rule, or ⌥↑ ⌥↓, to change its rank.
      </Text>
    </div>
  )
}

function TryField({
  address,
  onChange,
  children,
}: {
  address: string
  onChange: (address: string) => void
  children?: ReactNode
}) {
  return (
    <div className="proto-try">
      <TextField
        label="Try an address"
        showLabel
        size="sm"
        spellCheck={false}
        placeholder="https://"
        value={address}
        onChange={(event) => onChange(event.target.value)}
      />
      {children}
    </div>
  )
}

function TryResult({ model, match, empty }: { model: RulesModel; match: number; empty: boolean }) {
  return (
    <div className="proto-try-result" aria-live="polite">
      {empty ? (
        <Text size="sm" tone="faint">
          Paste a link to see where it opens.
        </Text>
      ) : match === -1 ? (
        <Text size="sm" tone="muted">
          No rule matches: opens in <strong>{model.openLinksIn}</strong>, as Open web links in says.
        </Text>
      ) : (
        <Text size="sm" tone="muted">
          Rule {match + 1} matches: opens in <strong>{model.rules[match]!.openIn}</strong>.
        </Text>
      )}
    </div>
  )
}

const MatchTag = () => (
  <span className="proto-match-tag">
    <Text size="xs" tone="accent">
      Matches
    </Text>
  </span>
)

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
      <div className="proto-grid proto-read-line">
        <span className="proto-grip">
          <Handle />
        </span>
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
        <span className="proto-arrow">
          <Icon name="arrow-right" size={12} />
        </span>
        <Select
          label="Open in"
          value={openIn}
          options={PLACES}
          onChange={(value) => setOpenIn(value as Place)}
        />
        <span className="proto-done">
          <Button size="sm" variant="primary" onClick={save}>
            Done
          </Button>
        </span>
      </div>
      {problem !== null && (
        <div className="proto-row-error">
          <ErrorMessage message={problem} />
        </div>
      )}
    </div>
  )
}

// One line of a read-only rule: handle, pattern, arrow, place, tag, remove, on one grid.
function ReadRow({
  rule,
  index,
  model,
  matches,
  onEdit,
  onPointerDown,
}: {
  rule: Rule
  index: number
  model: RulesModel
  matches: boolean
  onEdit: () => void
  onPointerDown: (event: React.PointerEvent<HTMLElement>) => void
}) {
  const problem = regexProblem(rule.pattern)
  return (
    <>
      <div className="proto-grid proto-read-line">
        <span className="proto-grip" onPointerDown={onPointerDown}>
          <Handle />
        </span>
        <button
          type="button"
          className="proto-read-main"
          aria-label={`Edit rule ${index + 1}: ${rule.pattern || "no pattern"}, opens in ${rule.openIn}`}
          onClick={onEdit}
        >
          <Text
            mono
            size="sm"
            truncate
            tone={problem !== null ? "danger" : rule.pattern === "" ? "faint" : "default"}
          >
            {rule.pattern || "No pattern"}
          </Text>
        </button>
        <span className="proto-arrow">
          <Icon name="arrow-right" size={12} />
        </span>
        <span className="proto-read-place">{rule.openIn}</span>
        <span className="proto-tag-cell">{matches && <MatchTag />}</span>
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
        <div className="proto-row-error">
          <ErrorMessage message={problem} />
        </div>
      )}
    </>
  )
}

function RuleList({
  model,
  match,
  editing,
  setEditing,
  after,
}: {
  model: RulesModel
  match: number
  editing: string | null
  setEditing: (id: string | null) => void
  after?: ReactNode
}) {
  const drag = useRulesDrag(model)
  return (
    <ol className="proto-read-list" aria-label="Rules by address">
      {model.rules.map((rule, index) => {
        const { onPointerDown, ...item } = drag.item(rule.id)
        return (
          <li
            key={rule.id}
            {...item}
            className="proto-read-row"
            data-match={(index === match && rule.id !== editing) || undefined}
            data-editing={rule.id === editing || undefined}
            onKeyDown={rule.id === editing ? undefined : reorderKeys(model, rule.id)}
          >
            {rule.id === editing ? (
              <RuleEditor rule={rule} model={model} onDone={() => setEditing(null)} />
            ) : (
              <ReadRow
                rule={rule}
                index={index}
                model={model}
                matches={index === match}
                onEdit={() => setEditing(rule.id)}
                onPointerDown={onPointerDown}
              />
            )}
          </li>
        )
      })}
      {after}
    </ol>
  )
}

function useTry(model: RulesModel) {
  const [address, setAddress] = useState(SAMPLE_ADDRESS)
  const empty = address.trim() === ""
  const match = empty ? -2 : firstMatch(model.rules, address.trim())
  return { address, setAddress, empty, match }
}

// Tester as before, fixed: aligned columns, one error mark, the tester flush with the list.
function Columns({ model }: { model: RulesModel }) {
  const [editing, setEditing] = useState<string | null>(null)
  const tried = useTry(model)
  const add = () => setEditing(model.add())
  return (
    <div className="proto-tester">
      <TryField address={tried.address} onChange={tried.setAddress}>
        <TryResult model={model} match={tried.match} empty={tried.empty} />
      </TryField>
      {model.rules.length === 0 ? (
        <Empty onAdd={add} />
      ) : (
        <>
          <RuleList model={model} match={tried.match} editing={editing} setEditing={setEditing} />
          <Foot onAdd={add} />
        </>
      )}
    </div>
  )
}

// Open web links in shows as the list's last line, so the list reads top to bottom as it runs.
function Fallback({ model }: { model: RulesModel }) {
  const [editing, setEditing] = useState<string | null>(null)
  const tried = useTry(model)
  const add = () => setEditing(model.add())
  const fallbackMatches = tried.match === -1
  return (
    <div className="proto-tester">
      <RuleList
        model={model}
        match={tried.match}
        editing={editing}
        setEditing={setEditing}
        after={
          <li
            className="proto-read-row proto-fallback-row"
            data-match={fallbackMatches || undefined}
          >
            <div className="proto-grid proto-read-line">
              <span />
              <span className="proto-fallback-label">
                <Text size="sm" tone="faint" italic>
                  {model.rules.length === 0 ? "Every link" : "Every other link"}
                </Text>
              </span>
              <span className="proto-arrow">
                <Icon name="arrow-right" size={12} />
              </span>
              <Text size="sm" tone="muted">
                {model.openLinksIn}
              </Text>
              <span className="proto-tag-cell">{fallbackMatches && <MatchTag />}</span>
              <span />
            </div>
          </li>
        }
      />
      <div className="proto-foot">
        <Button size="sm" variant="ghost" icon="plus" onClick={add}>
          Add a rule
        </Button>
        <Text size="xs" tone="faint">
          Drag a rule, or ⌥↑ ⌥↓, to change its rank. The last line follows Open web links in.
        </Text>
      </div>
      <div className="proto-try-below">
        <TryField address={tried.address} onChange={tried.setAddress} />
      </div>
    </div>
  )
}

function PatternCell({
  rule,
  model,
  autoFocus,
}: {
  rule: Rule
  model: RulesModel
  autoFocus: boolean
}) {
  const [draft, setDraft] = useState<string | null>(null)
  const commit = () => {
    if (draft !== null && draft !== rule.pattern) model.update(rule.id, { pattern: draft })
    setDraft(null)
  }
  return (
    <TextField
      label="Address pattern"
      className="proto-pattern"
      placeholder="^https://example\.com/"
      spellCheck={false}
      autoFocus={autoFocus}
      value={draft ?? rule.pattern}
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

// Every rule's fields stay editable in place, with the tester on top marking the rule that takes the address.
function Editable({ model }: { model: RulesModel }) {
  const [added, setAdded] = useState<string | null>(null)
  const tried = useTry(model)
  const drag = useRulesDrag(model)
  const add = () => setAdded(model.add())
  return (
    <div className="proto-tester">
      <TryField address={tried.address} onChange={tried.setAddress}>
        <TryResult model={model} match={tried.match} empty={tried.empty} />
      </TryField>
      {model.rules.length === 0 ? (
        <Empty onAdd={add} />
      ) : (
        <>
          <ol className="proto-read-list proto-editable-list" aria-label="Rules by address">
            {model.rules.map((rule, index) => {
              const { onPointerDown, ...item } = drag.item(rule.id)
              const problem = regexProblem(rule.pattern)
              return (
                <li
                  key={rule.id}
                  {...item}
                  className="proto-read-row"
                  data-match={index === tried.match || undefined}
                  onKeyDown={reorderKeys(model, rule.id)}
                >
                  <div className="proto-grid proto-edit-line">
                    <span className="proto-grip" onPointerDown={onPointerDown}>
                      <Handle />
                    </span>
                    <PatternCell rule={rule} model={model} autoFocus={rule.id === added} />
                    <span className="proto-arrow">
                      <Icon name="arrow-right" size={12} />
                    </span>
                    <Select
                      label="Open in"
                      value={rule.openIn}
                      options={PLACES}
                      onChange={(value) => model.update(rule.id, { openIn: value as Place })}
                    />
                    <span className="proto-tag-cell">{index === tried.match && <MatchTag />}</span>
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
                    <div className="proto-row-error">
                      <ErrorMessage message={problem} />
                    </div>
                  )}
                </li>
              )
            })}
          </ol>
          <Foot onAdd={add} />
        </>
      )}
    </div>
  )
}

export const VARIANTS: ReadonlyArray<Variant> = [
  { name: "Columns", Body: Columns },
  { name: "Fallback", Body: Fallback },
  { name: "Editable", Body: Editable },
]
