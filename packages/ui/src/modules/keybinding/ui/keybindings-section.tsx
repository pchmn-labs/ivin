import { RegistryContext, useAtomValue } from "@effect/atom-react"
import type { KeybindingEdit } from "@ivin/contracts/keybinding"
import { Cause } from "effect"
import { AsyncResult } from "effect/reactivity"
import { useContext, useEffect, useRef, useState } from "react"
import { Button, IconButton } from "../../../core/components/button/button.tsx"
import { EmptyMessage } from "../../../core/components/empty-message/empty-message.tsx"
import { ErrorMessage } from "../../../core/components/error-message/error-message.tsx"
import { Icon } from "../../../core/components/icon/icon.tsx"
import { KeyCap, RecordingKeyCap } from "../../../core/components/key-cap/key-cap.tsx"
import { LoadingRows } from "../../../core/components/loading-rows/loading-rows.tsx"
import { Pill } from "../../../core/components/pill/pill.tsx"
import { SearchField } from "../../../core/components/search-field/search-field.tsx"
import { Text } from "../../../core/components/text/text.tsx"
import { isMac } from "../adapters/platform.ts"
import { editKeybindingsOf } from "../atoms/edit-keybindings.ts"
import {
  commandRowsOf,
  keybindingsFileProblemAtom,
  userKeybindingsLoadedAtom,
} from "../atoms/keybindings.ts"
import { useKeyRecorder } from "../hooks/use-key-recorder.ts"
import { useOpenKeybindingsFile } from "../hooks/use-open-keybindings-file.ts"
import type { Platform } from "../rules/key.ts"
import {
  areaName,
  editFailureMessage,
  groupRows,
  heldLabel,
  hasKey,
  holderOf,
  keyLabel,
  recordEdits,
  recordedKey,
  refusal,
  removeEdits,
  resetEdits,
  type CommandRow,
  type KeyOfCommand,
} from "../rules/keybindings-section.ts"
import { problemMessage } from "../rules/problem-message.ts"
import "./keybindings-section.css"

interface Recording {
  readonly command: string
  // The key being changed, or null when a key is added.
  readonly old: KeyOfCommand | null
}

// Stays the same while the file changes under a recording, unlike the row's objects.
const keyId = (k: KeyOfCommand) => `${k.entry === null ? "default" : "user"} ${k.when} ${k.key}`

type Notice =
  | { readonly command: string; readonly kind: "refused"; readonly message: string }
  | {
      readonly command: string
      readonly kind: "conflict"
      readonly key: string
      readonly other: string
      readonly replace: ReadonlyArray<KeybindingEdit>
    }

function NoticeLine({
  notice,
  platform,
  onCancel,
  onReplace,
}: {
  readonly notice: Notice
  readonly platform: Platform
  readonly onCancel: () => void
  readonly onReplace: () => void
}) {
  return (
    <div className="iv-keybindings-section__notice" role="alert">
      <span className="iv-keybindings-section__notice-icon">
        <Icon name="triangle-alert" size={12} />
      </span>
      {notice.kind === "refused" ? (
        <>
          <Text size="sm">{notice.message}</Text>
          <span className="iv-keybindings-section__notice-actions">
            <Button size="sm" variant="ghost" onClick={onCancel}>
              Dismiss
            </Button>
          </span>
        </>
      ) : (
        <>
          <Text size="sm">
            {keyLabel(notice.key, platform)} already runs <strong>{notice.other}</strong> here.
          </Text>
          <span className="iv-keybindings-section__notice-actions">
            <Button size="sm" variant="ghost" onClick={onCancel}>
              Cancel
            </Button>
            <Button size="sm" onClick={onReplace}>
              Replace
            </Button>
          </span>
        </>
      )}
    </div>
  )
}

function Row({
  row,
  platform,
  readOnly,
  recording,
  held,
  notice,
  write,
  lastEdits,
  onRecord,
  onNoticeClose,
  onReplace,
}: {
  readonly row: CommandRow
  readonly platform: Platform
  readonly readOnly: boolean
  // The id of the key being recorded on this row, null for a new key, undefined for none.
  readonly recording: string | null | undefined
  readonly held: string | null
  readonly notice: Notice | null
  readonly write: (edits: ReadonlyArray<KeybindingEdit>) => void
  readonly lastEdits: ReadonlyArray<KeybindingEdit> | undefined
  readonly onRecord: (old: KeyOfCommand | null) => void
  readonly onNoticeClose: () => void
  readonly onReplace: (edits: ReadonlyArray<KeybindingEdit>) => void
}) {
  const result = useAtomValue(editKeybindingsOf(row.command.id))
  const failure = AsyncResult.isFailure(result)
    ? editFailureMessage(Cause.squash(result.cause))
    : null
  const where = areaName(row.area)
  const element = useRef<HTMLLIElement>(null)
  const wasRecording = useRef(false)
  const isRecording = recording !== undefined
  useEffect(() => {
    // The key cap that started recording is gone: focus stays on the row.
    if (wasRecording.current && !isRecording) {
      element.current?.querySelector<HTMLElement>("[data-return-focus]")?.focus()
    }
    wasRecording.current = isRecording
  }, [isRecording])
  return (
    <li
      ref={element}
      className="iv-keybindings-section__row"
      data-active={isRecording || notice !== null || undefined}
    >
      <div className="iv-keybindings-section__main">
        <div className="iv-keybindings-section__text">
          <div className="iv-keybindings-section__line">
            {row.changed && (
              <span className="iv-keybindings-section__changed" role="img" aria-label="Changed" />
            )}
            <Text weight="medium">{row.command.title}</Text>
            {where !== null && (
              <span className="iv-keybindings-section__where">
                <Text size="sm" tone="faint">
                  where
                </Text>
                <Pill tone="muted">{where}</Pill>
              </span>
            )}
          </div>
          <Text size="xs" tone="faint" mono>
            {row.command.id}
          </Text>
          {row.keys.some((k) => k.sequence) && (
            <Text size="xs" tone="faint">
              Two-key sequences are not handled yet.
            </Text>
          )}
        </div>
        <div className="iv-keybindings-section__keys">
          {row.keys.map((k) =>
            recording === keyId(k) ? (
              <RecordingKeyCap key={keyId(k)} held={held} />
            ) : readOnly ? (
              <kbd key={keyId(k)} className="iv-keybindings-section__key">
                {keyLabel(k.key, platform)}
              </kbd>
            ) : (
              <KeyCap
                key={keyId(k)}
                label={keyLabel(k.key, platform)}
                muted={k.sequence}
                {...(!k.sequence && { onChange: () => onRecord(k) })}
                onRemove={() => write(removeEdits(row, k))}
              />
            ),
          )}
          {recording === null && <RecordingKeyCap held={held} />}
          {!readOnly && (
            <span className="iv-keybindings-section__actions">
              {recording !== null && (
                <IconButton
                  icon="plus"
                  size="sm"
                  label="Add a key"
                  data-return-focus
                  onClick={() => onRecord(null)}
                />
              )}
              {row.changed && (
                <IconButton
                  icon="undo"
                  size="sm"
                  label="Reset to default"
                  onClick={() => write(resetEdits(row))}
                />
              )}
            </span>
          )}
        </div>
      </div>
      {notice !== null && (
        <NoticeLine
          notice={notice}
          platform={platform}
          onCancel={onNoticeClose}
          onReplace={() => notice.kind === "conflict" && onReplace(notice.replace)}
        />
      )}
      {failure !== null && lastEdits !== undefined && (
        <ErrorMessage message={failure} onRetry={() => write(lastEdits)} />
      )}
    </li>
  )
}

function FileProblem({
  message,
  onOpen,
}: {
  readonly message: string
  readonly onOpen: () => void
}) {
  return (
    <div className="iv-keybindings-section__problem" role="alert">
      <span className="iv-keybindings-section__problem-icon">
        <Icon name="circle-alert" size={14} />
      </span>
      <div className="iv-keybindings-section__problem-body">
        <Text weight="medium">{message}</Text>
        <Text size="sm" tone="muted">
          Fix the file and this section updates as soon as it is valid. Until then nothing here can
          be changed.
        </Text>
        <div className="iv-keybindings-section__problem-actions">
          <Button size="sm" icon="brackets-curly" onClick={onOpen}>
            Open keybindings.json
          </Button>
        </div>
      </div>
    </div>
  )
}

export function KeybindingsSection() {
  const platform = { mac: isMac() }
  const registry = useContext(RegistryContext)
  const rows = useAtomValue(commandRowsOf(platform.mac))
  const loaded = useAtomValue(userKeybindingsLoadedAtom)
  const problem = useAtomValue(keybindingsFileProblemAtom)
  const file = useOpenKeybindingsFile()
  const [query, setQuery] = useState("")
  const [recording, setRecording] = useState<Recording | null>(null)
  const [held, setHeld] = useState<string | null>(null)
  const [notice, setNotice] = useState<Notice | null>(null)
  const [lastEdits, setLastEdits] = useState<
    Readonly<Record<string, ReadonlyArray<KeybindingEdit>>>
  >({})

  const write = (command: string, edits: ReadonlyArray<KeybindingEdit>) => {
    setLastEdits((last) => ({ ...last, [command]: edits }))
    registry.set(editKeybindingsOf(command), edits)
  }

  const stop = () => {
    setHeld(null)
    setRecording(null)
  }

  useKeyRecorder(recording !== null, {
    onHeld: (pressed) => setHeld(pressed === null ? null : heldLabel(pressed, platform)),
    onCancel: stop,
    onRecord: (pressed) => {
      stop()
      const key = recordedKey(pressed, platform)
      const row = rows.find((r) => r.command.id === recording?.command)
      if (key === null || recording === null || row === undefined) return
      const when = recording.old?.when ?? row.area
      const refused = refusal(key, when, platform)
      if (refused !== null) {
        setNotice({ command: row.command.id, kind: "refused", message: refused })
        return
      }
      if (hasKey(row, key, when, platform)) return
      const taken = holderOf(rows, key, when, row.command.id, platform)
      if (taken === null) {
        write(row.command.id, recordEdits(row, recording.old, key))
        return
      }
      setNotice({
        command: row.command.id,
        kind: "conflict",
        key,
        other: taken.row.command.title,
        replace: recordEdits(row, recording.old, key, taken),
      })
    },
  })

  const groups = groupRows(rows, query, platform)
  return (
    <div className="iv-keybindings-section">
      {problem !== null && (
        <FileProblem message={problemMessage(problem)} onOpen={() => void file.open()} />
      )}
      <div className="iv-keybindings-section__toolbar">
        <div className="iv-keybindings-section__search">
          <SearchField
            label="Search keybindings"
            placeholder="Search by command or key"
            value={query}
            onChange={setQuery}
          />
        </div>
        <Button size="sm" icon="brackets-curly" onClick={() => void file.open()}>
          Open keybindings.json
        </Button>
      </div>
      {file.failure !== null && (
        <ErrorMessage message={file.failure} onRetry={() => void file.open()} />
      )}
      {!loaded ? (
        <LoadingRows label="Loading keybindings" />
      ) : groups.length === 0 ? (
        <EmptyMessage>No command or key matches “{query.trim()}”.</EmptyMessage>
      ) : (
        groups.map(([group, list]) => (
          <section key={group} className="iv-keybindings-section__group" aria-label={group}>
            <h3 className="iv-keybindings-section__group-title">{group}</h3>
            <ul className="iv-keybindings-section__list">
              {list.map((row) => (
                <Row
                  key={row.command.id}
                  row={row}
                  platform={platform}
                  readOnly={problem !== null}
                  recording={
                    recording?.command !== row.command.id
                      ? undefined
                      : recording.old === null
                        ? null
                        : keyId(recording.old)
                  }
                  held={held}
                  notice={notice?.command === row.command.id ? notice : null}
                  write={(edits) => write(row.command.id, edits)}
                  lastEdits={lastEdits[row.command.id]}
                  onRecord={(old) => {
                    setNotice(null)
                    setRecording({ command: row.command.id, old })
                  }}
                  onNoticeClose={() => setNotice(null)}
                  onReplace={(edits) => {
                    setNotice(null)
                    write(row.command.id, edits)
                  }}
                />
              ))}
            </ul>
          </section>
        ))
      )}
    </div>
  )
}
