import type { AttachedFile } from "@ivin/contracts/attached-file"
import { AttachedFileChip } from "../../transcript/ui/attached-file.tsx"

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
    <div className="iv-attached-files iv-attached-files--draft" data-testid="draft-files">
      {files.map((file, index) => (
        <AttachedFileChip
          key={index}
          file={file}
          onOpen={() => onOpen(file)}
          onRemove={() => onRemove(index)}
        />
      ))}
    </div>
  )
}
