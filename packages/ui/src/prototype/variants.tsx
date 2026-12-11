import { createContext, useContext, useRef, useState, type ReactNode } from "react"
import { Button, IconButton } from "../core/components/button/button.tsx"
import { EmptyMessage } from "../core/components/empty-message/empty-message.tsx"
import { Icon } from "../core/components/icon/icon.tsx"
import { Text } from "../core/components/text/text.tsx"
import {
  areaName,
  groupRows,
  keyLabel,
  heldLabel,
  recordedKey,
  type CommandRow,
  type KeyOfCommand,
  type KeybindingsModel,
  type Outcome,
} from "./model.ts"
import { useRecorder, type BodyProps, type Variant } from "./stage.tsx"

interface Editing {
  readonly command: string
  readonly old: KeyOfCommand | null
}

interface Notice {
  readonly command: string
  readonly key: string
  readonly outcome: Exclude<Outcome, { kind: "done" }>
}

// The editing state every variant shares: one row records at a time, one notice shows at a time.
function useEditing(model: KeybindingsModel) {
  const [editing, setEditing] = useState<Editing | null>(null)
  const [notice, setNotice] = useState<Notice | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const latest = useRef({ editing, model })
  latest.current = { editing, model }
  useRecorder(editing !== null, {
    onPreview: (held) => setPreview(held === null ? null : heldLabel(held)),
    onCommit: (pressed) => {
      const { editing, model } = latest.current
      const key = recordedKey(pressed)
      setPreview(null)
      if (key === null || editing === null) return
      const row = model.rows.find((r) => r.command.id === editing.command)!
      const outcome = model.record(row, editing.old, key)
      setEditing(null)
      setNotice(outcome.kind === "done" ? null : { command: row.command.id, key, outcome })
    },
    onCancel: () => {
      setPreview(null)
      setEditing(null)
    },
  })
  const start = (command: string, old: KeyOfCommand | null) => {
    setNotice(null)
    setEditing({ command, old })
  }
  const isRecording = (row: CommandRow, old: KeyOfCommand | null) =>
    editing?.command === row.command.id && editing.old === old
  return {
    editing,
    preview,
    notice,
    start,
    isRecording,
    clearNotice: () => setNotice(null),
    stop: () => setEditing(null),
  }
}

type EditingState = ReturnType<typeof useEditing>

function KeyCap({
  k,
  onChange,
  onRemove,
  recording,
}: {
  readonly k: KeyOfCommand
  readonly onChange: () => void
  readonly onRemove: () => void
  readonly recording: boolean
}) {
  if (recording) return <RecordingCap />
  return (
    <span className="kb-cap-wrap" data-sequence={k.sequence || undefined}>
      <button
        type="button"
        className="kb-cap"
        onClick={k.sequence ? undefined : onChange}
        aria-label={
          k.sequence ? `${keyLabel(k.key)}, not handled yet` : `Change ${keyLabel(k.key)}`
        }
        title={k.sequence ? "ivin does not handle two-key sequences yet" : "Change this key"}
      >
        {keyLabel(k.key)}
      </button>
      <button
        type="button"
        className="kb-cap-remove"
        aria-label={`Remove ${keyLabel(k.key)}`}
        onClick={onRemove}
      >
        <Icon name="x" size={12} />
      </button>
    </span>
  )
}

const PreviewContext = createContext<string | null>(null)

function RecordingCap({ label = "Press a key" }: { readonly label?: string }) {
  const preview = useContext(PreviewContext)
  if (preview !== null && preview !== "") {
    return (
      <span className="kb-cap kb-cap--recording kb-cap--held" role="status">
        <span className="kb-rec-dot" aria-hidden="true" />
        {preview}
      </span>
    )
  }
  return (
    <span className="kb-cap kb-cap--recording" role="status">
      <span className="kb-rec-dot" aria-hidden="true" />
      {label}
    </span>
  )
}

function NoticeLine({
  notice,
  onClose,
}: {
  readonly notice: Notice
  readonly onClose: () => void
}) {
  if (notice.outcome.kind === "refused") {
    return (
      <div className="kb-notice" role="alert">
        <Icon name="triangle-alert" size={12} />
        <Text size="sm">{notice.outcome.message}</Text>
      </div>
    )
  }
  const { other, replace } = notice.outcome
  return (
    <div className="kb-notice kb-notice--conflict" role="alert">
      <Icon name="triangle-alert" size={12} />
      <Text size="sm">
        <kbd className="kb-inline-key">{keyLabel(notice.key)}</kbd> already runs{" "}
        <strong>{other}</strong> here.
      </Text>
      <span className="kb-notice-actions">
        <Button size="sm" variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        <Button
          size="sm"
          onClick={() => {
            replace()
            onClose()
          }}
        >
          Replace
        </Button>
      </span>
    </div>
  )
}

function SequenceNote({ row }: { readonly row: CommandRow }) {
  return row.keys.some((k) => k.sequence) ? (
    <Text size="xs" tone="faint">
      Two-key sequences are not handled yet.
    </Text>
  ) : null
}

function Groups({
  query,
  model,
  children,
}: {
  readonly query: string
  readonly model: KeybindingsModel
  readonly children: (group: string, rows: ReadonlyArray<CommandRow>) => ReactNode
}) {
  const groups = groupRows(model.rows, query)
  if (groups.length === 0) {
    return <EmptyMessage>No command or key matches “{query.trim()}”.</EmptyMessage>
  }
  return <>{groups.map(([group, rows]) => children(group, rows))}</>
}

/* 1. Table: one dense line per command, VS Code-like columns, actions on hover. */

function TableRow({
  row,
  model,
  ed,
}: {
  row: CommandRow
  model: KeybindingsModel
  ed: EditingState
}) {
  const notice = ed.notice?.command === row.command.id ? ed.notice : null
  const adding = ed.isRecording(row, null)
  return (
    <>
      <div
        className="kb-trow"
        role="row"
        data-active={adding || ed.editing?.command === row.command.id || undefined}
      >
        <span className="kb-tcell kb-tcell--title" role="cell">
          <span
            className="kb-changed-dot"
            data-on={row.changed || undefined}
            aria-label={row.changed ? "Changed" : undefined}
          />
          {row.command.title}
        </span>
        <span className="kb-tcell kb-tcell--keys" role="cell">
          {row.keys.map((k) => (
            <KeyCap
              key={`${k.key} ${k.when}`}
              k={k}
              recording={ed.isRecording(row, k)}
              onChange={() => ed.start(row.command.id, k)}
              onRemove={() => model.remove(row, k)}
            />
          ))}
          {adding ? <RecordingCap /> : null}
          {row.keys.length === 0 && !adding ? <span className="kb-none">—</span> : null}
        </span>
        <span className="kb-tcell kb-tcell--where" role="cell">
          {areaName(row.area)}
        </span>
        <span className="kb-tcell kb-tcell--actions" role="cell">
          <IconButton
            icon="plus"
            size="sm"
            label="Add a key"
            onClick={() => ed.start(row.command.id, null)}
          />
          {row.changed ? (
            <IconButton
              icon="undo"
              size="sm"
              label="Reset to default"
              onClick={() => model.reset(row)}
            />
          ) : (
            <span className="kb-action-gap" />
          )}
        </span>
      </div>
      {notice !== null && (
        <div className="kb-trow-notice">
          <NoticeLine notice={notice} onClose={ed.clearNotice} />
        </div>
      )}
    </>
  )
}

function Table({ model, query }: BodyProps) {
  const ed = useEditing(model)
  return (
    <div className="kb-table" role="table" aria-label="Keybindings">
      <div className="kb-thead" role="row">
        <span role="columnheader">Command</span>
        <span role="columnheader">Keys</span>
        <span role="columnheader">Where</span>
        <span />
      </div>
      <Groups query={query} model={model}>
        {(group, rows) => (
          <div key={group} role="rowgroup">
            <div className="kb-tgroup">{group}</div>
            {rows.map((row) => (
              <TableRow key={row.command.id} row={row} model={model} ed={ed} />
            ))}
          </div>
        )}
      </Groups>
    </div>
  )
}

/* Rows riff: title and area on one line, the command id under it, no separators. */

type RowStyle = "inline" | "tag" | "hover"

function RiffRow({
  row,
  model,
  ed,
  look,
}: {
  row: CommandRow
  model: KeybindingsModel
  ed: EditingState
  look: RowStyle
}) {
  const notice = ed.notice?.command === row.command.id ? ed.notice : null
  const adding = ed.isRecording(row, null)
  const where = areaName(row.area)
  const iconActions = look !== "inline"
  return (
    <li
      className="kb-rrow"
      data-look={look}
      data-active={ed.editing?.command === row.command.id || undefined}
    >
      <div className="kb-rrow-text">
        <div className="kb-rrow-line">
          {look !== "tag" && (
            <span
              className="kb-changed-dot"
              data-on={row.changed || undefined}
              aria-label={row.changed ? "Changed" : undefined}
            />
          )}
          <Text weight="medium">{row.command.title}</Text>
          {where !== null &&
            (look === "tag" ? (
              <span className="kb-tag">{where}</span>
            ) : look === "hover" ? (
              <span className="kb-rrow-where">
                <span className="kb-rrow-where-label">where</span>
                <span className="kb-tag">{where}</span>
              </span>
            ) : (
              <span className="kb-rrow-where">{where}</span>
            ))}
          {look === "tag" && row.changed && <span className="kb-tag kb-tag--changed">Changed</span>}
        </div>
        <code className="kb-rrow-id">{row.command.id}</code>
        <SequenceNote row={row} />
        {notice !== null && <NoticeLine notice={notice} onClose={ed.clearNotice} />}
      </div>
      <div className="kb-rrow-keys">
        {row.keys.map((k) => (
          <KeyCap
            key={`${k.key} ${k.when}`}
            k={k}
            recording={ed.isRecording(row, k)}
            onChange={() => ed.start(row.command.id, k)}
            onRemove={() => model.remove(row, k)}
          />
        ))}
        {adding && <RecordingCap />}
        <span className="kb-rrow-actions">
          {iconActions ? (
            <>
              {!adding && (
                <IconButton
                  icon="plus"
                  size="sm"
                  label="Add a key"
                  onClick={() => ed.start(row.command.id, null)}
                />
              )}
              {row.changed ? (
                <IconButton
                  icon="undo"
                  size="sm"
                  label="Reset to default"
                  onClick={() => model.reset(row)}
                />
              ) : look === "hover" ? null : (
                <span className="kb-action-gap" />
              )}
            </>
          ) : (
            <>
              {!adding && (
                <Button
                  size="sm"
                  variant="ghost"
                  icon="plus"
                  onClick={() => ed.start(row.command.id, null)}
                >
                  Add
                </Button>
              )}
              {row.changed && (
                <Button size="sm" variant="ghost" icon="undo" onClick={() => model.reset(row)}>
                  Reset
                </Button>
              )}
            </>
          )}
        </span>
      </div>
    </li>
  )
}

const riff = (look: RowStyle) =>
  function RowsRiff({ model, query }: BodyProps) {
    const ed = useEditing(model)
    return (
      <PreviewContext.Provider value={ed.preview}>
        <Groups query={query} model={model}>
          {(group, rows) => (
            <section key={group} className="kb-rgroup">
              <h3 className="kb-sgroup-title">{group}</h3>
              <ul className="kb-rlist" data-look={look}>
                {rows.map((row) => (
                  <RiffRow key={row.command.id} row={row} model={model} ed={ed} look={look} />
                ))}
              </ul>
            </section>
          )}
        </Groups>
      </PreviewContext.Provider>
    )
  }

/* 3. Inspector: a quiet list like the palette's; a row opens in place to edit it. */

function InspectorPanel({
  row,
  model,
  ed,
}: {
  row: CommandRow
  model: KeybindingsModel
  ed: EditingState
}) {
  const notice = ed.notice?.command === row.command.id ? ed.notice : null
  const where = areaName(row.area) ?? "Everywhere in the window"
  return (
    <div className="kb-panel">
      <div className="kb-panel-inner">
        <ul className="kb-panel-keys">
          {row.keys.map((k) => (
            <li key={`${k.key} ${k.when}`} className="kb-panel-key">
              {ed.isRecording(row, k) ? (
                <RecordingCap label="Press the new key · Esc to cancel" />
              ) : (
                <kbd className="kb-cap kb-cap--static">{keyLabel(k.key)}</kbd>
              )}
              {k.sequence && (
                <Text size="xs" tone="faint">
                  Not handled yet
                </Text>
              )}
              <span className="kb-panel-key-actions">
                {!k.sequence && (
                  <Button size="sm" variant="ghost" onClick={() => ed.start(row.command.id, k)}>
                    Change
                  </Button>
                )}
                <Button size="sm" variant="ghost" onClick={() => model.remove(row, k)}>
                  Remove
                </Button>
              </span>
            </li>
          ))}
          {row.keys.length === 0 && !ed.isRecording(row, null) && (
            <li className="kb-panel-key">
              <Text size="sm" tone="faint">
                No key runs this command.
              </Text>
            </li>
          )}
          {ed.isRecording(row, null) && (
            <li className="kb-panel-key">
              <RecordingCap label="Press a key · Esc to cancel" />
            </li>
          )}
        </ul>
        {notice !== null && <NoticeLine notice={notice} onClose={ed.clearNotice} />}
        <div className="kb-panel-foot">
          <Text size="sm" tone="muted">
            {where}
            {row.defaultKeys.length > 0 && ` · Default ${row.defaultKeys.map(keyLabel).join(", ")}`}
          </Text>
          <span className="kb-panel-foot-actions">
            {row.changed && (
              <Button size="sm" variant="ghost" icon="undo" onClick={() => model.reset(row)}>
                Reset to default
              </Button>
            )}
            <Button size="sm" icon="plus" onClick={() => ed.start(row.command.id, null)}>
              Add a key
            </Button>
          </span>
        </div>
      </div>
    </div>
  )
}

function Inspector({ model, query }: BodyProps) {
  const ed = useEditing(model)
  const [open, setOpen] = useState<string | null>("composer.send")
  return (
    <Groups query={query} model={model}>
      {(group, rows) => (
        <section key={group} className="kb-igroup">
          <h3 className="kb-sgroup-title">{group}</h3>
          <ul className="kb-ilist">
            {rows.map((row) => {
              const isOpen = open === row.command.id
              return (
                <li key={row.command.id} className="kb-irow" data-open={isOpen || undefined}>
                  <button
                    type="button"
                    className="kb-irow-head"
                    aria-expanded={isOpen}
                    onClick={() => {
                      ed.stop()
                      ed.clearNotice()
                      setOpen(isOpen ? null : row.command.id)
                    }}
                  >
                    <span className="kb-changed-dot" data-on={row.changed || undefined} />
                    <span className="kb-irow-title">{row.command.title}</span>
                    <span className="kb-irow-keys">
                      {row.keys.length === 0 ? (
                        <span className="kb-none">—</span>
                      ) : (
                        row.keys.map((k) => keyLabel(k.key)).join("  ")
                      )}
                    </span>
                    <Icon name="chevron-right" size={12} />
                  </button>
                  <div className="kb-irow-body" aria-hidden={!isOpen}>
                    {isOpen && <InspectorPanel row={row} model={model} ed={ed} />}
                  </div>
                </li>
              )
            })}
          </ul>
        </section>
      )}
    </Groups>
  )
}

export const VARIANTS: ReadonlyArray<Variant> = [
  { name: "Inline", Body: riff("inline") },
  { name: "Tags", Body: riff("tag") },
  { name: "Hover", Body: riff("hover") },
]
