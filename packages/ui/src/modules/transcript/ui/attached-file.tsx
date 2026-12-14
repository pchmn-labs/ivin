import { RegistryContext, useAtomValue } from "@effect/atom-react"
import { type AttachedFile, attachedFileName } from "@ivin/contracts/attached-file"
import { useContext } from "react"
import { Icon } from "../../../core/components/icon/icon.tsx"
import { notify } from "../../../core/components/notification/notification-manager.ts"
import { byteSize } from "../../../shared/rules/byte-size.ts"
import { openFileFailure } from "../../tab/rules/sub-view-failure.ts"
import { runOpenView } from "../../view/atoms/open-view.ts"
import { fileIconsAtom } from "../../plugin/atoms/contributions.ts"
import { fileIconOf } from "../../plugin/rules/file-icon.ts"
import "./pasted-text.css"
import "./attached-file.css"

export const attachedFileLabel = (file: AttachedFile) =>
  `${attachedFileName(file.path)} · ${byteSize(file.bytes)}`

export const useOpenAttachedFile = (sessionId: string) => {
  const registry = useContext(RegistryContext)
  return async (file: AttachedFile) => {
    const failure = await runOpenView(
      registry,
      { sessionId, view: "files/file", params: { path: file.path } },
      (error) => openFileFailure(error, file.path),
    )
    if (failure !== undefined) notify({ message: failure.text })
  }
}

export function AttachedFileMarker({
  file,
  onOpen,
}: {
  readonly file: AttachedFile
  readonly onOpen: () => void
}) {
  return (
    <button
      type="button"
      className="iv-paste-marker"
      aria-label={`Open ${attachedFileName(file.path)}`}
      onClick={onOpen}
    >
      <Icon name="file" size={12} />
      {attachedFileName(file.path)}
    </button>
  )
}

// The file-icons plugin draws the common types; anything else keeps the plain file glyph.
function AttachedFileIcon({ name }: { readonly name: string }) {
  const fileIcons = useAtomValue(fileIconsAtom)
  return (
    <span className="iv-file-chip__icon" aria-hidden>
      {fileIconOf(fileIcons, { name, folder: false, open: false }) ?? (
        <Icon name="file" size={14} />
      )}
    </span>
  )
}

export function AttachedFileChip({
  file,
  onOpen,
  onRemove,
}: {
  readonly file: AttachedFile
  readonly onOpen: () => void
  readonly onRemove?: () => void
}) {
  const name = attachedFileName(file.path)
  return (
    <span className="iv-file-chip">
      <button
        type="button"
        className="iv-file-chip__open"
        aria-label={`Open ${name}`}
        title={name}
        onClick={onOpen}
      >
        <AttachedFileIcon name={name} />
        <span className="iv-file-chip__name">{name}</span>
        <span className="iv-file-chip__size">{byteSize(file.bytes)}</span>
      </button>
      {onRemove && (
        <button
          type="button"
          className="iv-file-chip__remove"
          aria-label={`Remove ${name}`}
          onClick={onRemove}
        >
          <Icon name="x" size={12} />
        </button>
      )}
    </span>
  )
}
