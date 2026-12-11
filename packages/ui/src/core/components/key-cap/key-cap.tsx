import { Icon } from "../icon/icon.tsx"
import "./key-cap.css"

// A key the user can change with a click and remove with its ×; with no `onChange`, only removed.
export function KeyCap({
  label,
  onChange,
  onRemove,
  muted = false,
}: {
  readonly label: string
  readonly onChange?: () => void
  readonly onRemove: () => void
  readonly muted?: boolean
}) {
  return (
    <span className="iv-key-cap" data-muted={muted || undefined}>
      {onChange === undefined ? (
        <kbd className="iv-key-cap__key">{label}</kbd>
      ) : (
        <button
          type="button"
          className="iv-key-cap__key"
          aria-label={`Change ${label}`}
          onClick={onChange}
        >
          {label}
        </button>
      )}
      <button
        type="button"
        className="iv-key-cap__remove"
        aria-label={`Remove ${label}`}
        onClick={onRemove}
      >
        <Icon name="x" size={12} />
      </button>
    </span>
  )
}

// Where the next key goes while one is recorded: the keys held so far, else a prompt.
export function RecordingKeyCap({ held }: { readonly held: string | null }) {
  return (
    <span className="iv-key-cap__key iv-key-cap__key--recording" role="status">
      <span className="iv-key-cap__dot" aria-hidden="true" />
      {held === null || held === "" ? "Press a key" : held}
    </span>
  )
}
