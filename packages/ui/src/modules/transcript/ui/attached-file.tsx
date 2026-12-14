import { RegistryContext } from "@effect/atom-react"
import { type AttachedFile, attachedFileName } from "@ivin/contracts/attached-file"
import { useContext } from "react"
import { Icon } from "../../../core/components/icon/icon.tsx"
import { notify } from "../../../core/components/notification/notification-manager.ts"
import { byteSize } from "../../../shared/rules/byte-size.ts"
import { openFileFailure } from "../../tab/rules/sub-view-failure.ts"
import { runOpenView } from "../../view/atoms/open-view.ts"
import "./pasted-text.css"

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

export function AttachedFileTile({
  file,
  onOpen,
}: {
  readonly file: AttachedFile
  readonly onOpen: () => void
}) {
  return (
    <button
      type="button"
      className="iv-paste-tile iv-file-tile"
      aria-label={`Open ${attachedFileName(file.path)}`}
      onClick={onOpen}
    >
      <span className="iv-file-tile__name">
        <Icon name="file" size={14} />
        <span>{attachedFileName(file.path)}</span>
      </span>
      <span className="iv-paste-tile__label">{byteSize(file.bytes)}</span>
    </button>
  )
}
