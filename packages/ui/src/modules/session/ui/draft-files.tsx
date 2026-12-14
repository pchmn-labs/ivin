import { type AttachedFile, attachedFileName } from "@ivin/contracts/attached-file"
import { Icon } from "../../../core/components/icon/icon.tsx"
import { AttachedFileTile } from "../../transcript/ui/attached-file.tsx"
import "./draft-images.css"

export function DraftFiles({
  files,
  onOpen,
  onRemove,
}: {
  files: ReadonlyArray<AttachedFile>
  onOpen: (file: AttachedFile) => void
  onRemove: (index: number) => void
}) {
  if (files.length === 0) return null
  return (
    <div className="iv-draft-images" data-testid="draft-files">
      {files.map((file, index) => (
        <div key={index} className="iv-draft-images__item">
          <AttachedFileTile file={file} onOpen={() => onOpen(file)} />
          <button
            type="button"
            className="iv-draft-images__remove"
            aria-label={`Remove ${attachedFileName(file.path)}`}
            onClick={() => onRemove(index)}
          >
            <Icon name="x" size={12} />
          </button>
        </div>
      ))}
    </div>
  )
}
