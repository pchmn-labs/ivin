import { useAtomSet, useAtomValue } from "@effect/atom-react"
import { Button, ErrorMessage, Icon, IconButton, TextField } from "@ivin/kit"
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react"
import { Text } from "../../../core/components/text/text.tsx"
import { setSettingOf, shownSettingOf } from "../atoms/set-setting.ts"
import { settingsAtom } from "../atoms/settings.ts"
import {
  countText,
  nameProblem,
  variableList,
  variableRecord,
  type Variable,
} from "../rules/environment-variables.ts"
import { pendingAfter, pendingList, replacedItem, type PendingList } from "../rules/list-setting.ts"
import { settingValue } from "../rules/setting-value.ts"
import type { PageSetting } from "../rules/settings-page-sections.ts"
import "./variables-setting.css"

type Column = "name" | "value"

function VariableEditor({
  variable,
  others,
  focus,
  disabled,
  onSave,
  onCancel,
}: {
  variable: Variable
  others: ReadonlyArray<string>
  focus: Column
  disabled: boolean
  onSave: (variable: Variable) => void
  onCancel: () => void
}) {
  const [name, setName] = useState(variable.name)
  const [value, setValue] = useState(variable.value)
  // The name's problem waits for Done, so an empty new line shows none.
  const [tried, setTried] = useState(false)
  const nameField = useRef<HTMLInputElement>(null)
  const valueField = useRef<HTMLInputElement>(null)
  const problemId = useId()
  useEffect(() => {
    const field = focus === "name" ? nameField : valueField
    field.current?.focus()
  }, [focus])
  const problem = tried ? nameProblem(name, others) : null
  const done = () => {
    if (disabled) return
    setTried(true)
    if (nameProblem(name, others) === null) onSave({ name, value })
    else nameField.current?.focus()
  }
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Enter") {
      // Else the key's press clicks the line that takes the focus back, which opens it again.
      event.preventDefault()
      done()
    }
    if (event.key === "Escape") {
      event.stopPropagation()
      onCancel()
    }
  }
  return (
    <div>
      <div className="iv-variables-setting__line">
        <TextField
          ref={nameField}
          label="Name"
          className="iv-variables-setting__mono"
          spellCheck={false}
          autoCapitalize="off"
          placeholder="NAME"
          value={name}
          aria-invalid={problem !== null}
          {...(problem !== null && { "aria-describedby": problemId })}
          onChange={(event) => setName(event.target.value.trim())}
          onKeyDown={onKeyDown}
        />
        <TextField
          ref={valueField}
          label="Value"
          className="iv-variables-setting__mono"
          spellCheck={false}
          autoCapitalize="off"
          placeholder="Value"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          onKeyDown={onKeyDown}
        />
        <span className="iv-variables-setting__end">
          <Button size="sm" variant="primary" disabled={disabled} onClick={done}>
            Done
          </Button>
        </span>
      </div>
      {problem !== null && (
        <div id={problemId} className="iv-variables-setting__problem">
          <ErrorMessage message={problem} />
        </div>
      )}
    </div>
  )
}

function VariableLine({
  variable: { name, value },
  disabled,
  onEdit,
  onRemove,
}: {
  variable: Variable
  disabled: boolean
  onEdit: (focus: Column) => void
  onRemove: () => void
}) {
  return (
    <div className="iv-variables-setting__line">
      <button
        type="button"
        className="iv-variables-setting__cell"
        data-column="name"
        aria-label={`Edit ${name}: ${value || "empty"}`}
        disabled={disabled}
        onClick={() => onEdit("name")}
      >
        <span className="iv-variables-setting__text">{name}</span>
      </button>
      {/* One stop per line: the name; the value is for the pointer. */}
      <button
        type="button"
        className="iv-variables-setting__cell"
        data-column="value"
        tabIndex={-1}
        aria-hidden
        disabled={disabled}
        onClick={() => onEdit("value")}
      >
        <span className="iv-variables-setting__text">{value || "Empty"}</span>
      </button>
      <span className="iv-variables-setting__end iv-variables-setting__remove">
        <IconButton
          icon="x"
          size="sm"
          label={`Remove ${name}`}
          disabled={disabled}
          onClick={onRemove}
        />
      </span>
    </div>
  )
}

// An agent's environment variables, folded behind their count; `save` writes them all.
export function VariablesSetting({
  setting,
  disabled,
  nested,
}: {
  setting: PageSetting
  disabled: boolean
  nested?: boolean
}) {
  const { failure } = useAtomValue(shownSettingOf(setting.path))
  const write = useAtomSet(setSettingOf(setting.path))
  const writing = useAtomValue(setSettingOf(setting.path)).waiting
  const written = variableList(settingValue(useAtomValue(settingsAtom), setting.path))
  const writtenText = JSON.stringify(written)
  const [pending, setPending] = useState<PendingList<Variable> | null>(null)
  useEffect(() => {
    setPending((current) => pendingAfter(current, writtenText, writing))
  }, [writtenText, writing])
  const variables = pending?.items ?? written
  const save = (next: ReadonlyArray<Variable>) => {
    setPending((current) => pendingList(next, writtenText, current))
    write(variableRecord(next))
  }

  const [open, setOpen] = useState(false)
  // By name, since a change made outside the page can move the line; null adds a variable.
  const [editing, setEditing] = useState<{ name: string | null; focus: Column } | null>(null)
  const [focusAfter, setFocusAfter] = useState<number | "add" | null>(null)
  const body = useRef<HTMLDivElement>(null)
  const bodyId = useId()
  const pathId = useId()
  useEffect(() => {
    if (focusAfter === null) return
    setFocusAfter(null)
    const names =
      body.current?.querySelectorAll<HTMLElement>(
        '.iv-variables-setting__cell[data-column="name"]',
      ) ?? []
    const line = focusAfter === "add" ? undefined : names[Math.min(focusAfter, names.length - 1)]
    ;(
      line ?? body.current?.querySelector<HTMLElement>(".iv-variables-setting__add button")
    )?.focus()
  }, [focusAfter])

  const found = variables.findIndex(({ name }) => name === editing?.name)
  // A variable removed from the file while it is edited is added back by Done.
  const at = found === -1 ? variables.length : found
  const adding = editing !== null && found === -1
  const finish = (index: number | "add") => {
    setEditing(null)
    setFocusAfter(index)
  }
  const editor = editing !== null && (
    <li key="editor" className="iv-variables-setting__item">
      <VariableEditor
        variable={variables[at] ?? { name: editing.name ?? "", value: "" }}
        others={variables.filter((_, index) => index !== at).map(({ name }) => name)}
        focus={editing.focus}
        disabled={disabled}
        onSave={(next) => {
          save(replacedItem(variables, at, next))
          finish(at)
        }}
        onCancel={() => finish(adding ? "add" : at)}
      />
    </li>
  )
  const failed = failure !== null && (
    <div className="iv-variables-setting__failure">
      <ErrorMessage message={failure} onRetry={() => save(variables)} />
    </div>
  )

  return (
    <li className="iv-settings-page__setting" data-nested={nested || undefined}>
      <div className="iv-variables-setting">
        <button
          type="button"
          className="iv-variables-setting__toggle"
          aria-expanded={open}
          aria-controls={bodyId}
          aria-describedby={pathId}
          onClick={() => setOpen(!open)}
        >
          <Text weight="medium">{setting.label}</Text>
          <span className="iv-variables-setting__count">
            {!open && countText(variables.length)}
            <span className="iv-variables-setting__chevron" data-open={open || undefined}>
              <Icon name="chevron-right" size={12} />
            </span>
          </span>
        </button>
        {open && (
          <div className="iv-variables-setting__description">
            <Text size="sm" tone="muted">
              {setting.description}
            </Text>
          </div>
        )}
        <div id={pathId} className="iv-settings-page__path">
          <Text size="xs" tone="faint" mono>
            {setting.path}
          </Text>
        </div>
        {/* Hidden rather than removed, so folding keeps what is being typed. */}
        <div ref={body} id={bodyId} className="iv-variables-setting__body" hidden={!open}>
          {(variables.length > 0 || adding) && (
            <ul className="iv-variables-setting__list" aria-label={setting.label}>
              {variables.map((variable, index) =>
                index === found ? (
                  editor
                ) : (
                  <li key={`variable ${variable.name}`} className="iv-variables-setting__item">
                    <VariableLine
                      variable={variable}
                      disabled={disabled || editing !== null}
                      onEdit={(focus) => setEditing({ name: variable.name, focus })}
                      onRemove={() => {
                        save(variables.filter((_, other) => other !== index))
                        setFocusAfter(index)
                      }}
                    />
                  </li>
                ),
              )}
              {adding && editor}
            </ul>
          )}
          {failed}
          <span className="iv-variables-setting__add">
            <Button
              size="sm"
              variant="ghost"
              icon="plus"
              disabled={disabled || editing !== null}
              onClick={() => setEditing({ name: null, focus: "name" })}
            >
              Add a variable
            </Button>
          </span>
        </div>
        {!open && failed}
      </div>
    </li>
  )
}
