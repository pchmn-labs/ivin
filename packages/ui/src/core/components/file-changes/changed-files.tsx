import { PreviewCard } from "@base-ui/react/preview-card"
import { useAtomValue } from "@effect/atom-react"
import type { ChangedFilesProps } from "@ivin/plugin-api/ui"
import { useState } from "react"
import { fileIconsAtom } from "../../../modules/plugin/atoms/contributions.ts"
import { fileIconOf } from "../../../modules/plugin/rules/file-icon.ts"
import { Icon } from "../icon/icon.tsx"
import { Tooltip } from "../tooltip/tooltip.tsx"
import { useKeyHint } from "../../../modules/keybinding/hooks/use-key-hint.ts"
import { fileName } from "../../../modules/file/rules/file-name.ts"
import { ChangeCard } from "./change-card.tsx"
import { LineCounts, folderOf } from "./line-counts.tsx"
import "./file-changes.css"

const SHOWN = 3

export function ChangedFiles({ files, onOpen, onOpenAll }: ChangedFilesProps) {
  const fileIcons = useAtomValue(fileIconsAtom)
  const [all, setAll] = useState(false)
  const viewAllHint = useKeyHint("View all changes", "allChanges.open")
  const shown = all ? files : files.slice(0, SHOWN)
  const total = files.reduce(
    (sum, file) => ({ added: sum.added + file.added, removed: sum.removed + file.removed }),
    { added: 0, removed: 0 },
  )
  return (
    <section className="iv-changed-files" aria-label="Changed files">
      <header className="iv-changed-files__head">
        <span>
          Changed {files.length} {files.length === 1 ? "file" : "files"}
        </span>
        <LineCounts {...total} />
        {onOpenAll !== undefined && (
          <Tooltip content={viewAllHint}>
            <button type="button" className="iv-changed-files__all" onClick={onOpenAll}>
              View all changes
            </button>
          </Tooltip>
        )}
      </header>
      {shown.map((file) => {
        const name = fileName(file.path)
        return (
          <PreviewCard.Root key={file.path}>
            <PreviewCard.Trigger
              delay={300}
              closeDelay={150}
              render={
                <button
                  type="button"
                  className="iv-changed-files__row"
                  onClick={() => onOpen(file.path)}
                />
              }
            >
              <span className="iv-changed-files__icon" aria-hidden>
                {fileIconOf(fileIcons, { name, folder: false, open: false }) ?? (
                  <Icon name="file" size={14} />
                )}
              </span>
              <span className="iv-changed-files__name">{name}</span>
              <span className="iv-changed-files__folder">{folderOf(file.path)}</span>
              <LineCounts added={file.added} removed={file.removed} />
            </PreviewCard.Trigger>
            <ChangeCard {...file} />
          </PreviewCard.Root>
        )
      })}
      {files.length > SHOWN && (
        <button
          type="button"
          className="iv-changed-files__more"
          aria-expanded={all}
          onClick={() => setAll(!all)}
        >
          {all ? "Show fewer files" : `Show ${files.length - SHOWN} more files`}
        </button>
      )}
    </section>
  )
}
